import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
test('LAB finance requires an explicit grant and valid session, serializes writes and preserves history', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = (n) => '10000000-0000-4000-8000-00000000000' + n;
  await db.exec(`
 create role authenticated; create role anon; create role service_role;
 create schema auth;create schema house_lab; grant usage on schema house_lab to authenticated;
 create function auth.jwt() returns jsonb language sql as $$select current_setting('request.jwt.claims',true)::jsonb$$;
 create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;
 create table auth.sessions(id uuid,user_id uuid,not_after timestamptz);
 create table public.household_members(household_id uuid,user_id uuid);
 create table house_lab.houses(id uuid primary key);
 insert into house_lab.houses values('${id(0)}');
 insert into public.household_members values('${id(0)}','${id(1)}'),('${id(0)}','${id(2)}');
 create table house_lab.members as table public.household_members;
 insert into auth.sessions values('${id(4)}','${id(1)}',null),('${id(5)}','${id(2)}',null),('${id(6)}','${id(3)}',null);
 create table house_lab.items(household_id uuid);create table house_lab.products(household_id uuid);
 create table house_lab.requests(household_id uuid);create table house_lab.locations(household_id uuid);
 create table public.inventory_items(id text);insert into public.inventory_items values('unchanged');`);
  await db.exec(await readFile('db/house_lab_finance.sql', 'utf8'));
  const auth = async (n, provider = 'google') => {
    await db.exec('reset role;set role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({
        sub: id(n),
        session_id: id(n + 3),
        app_metadata: { provider },
      }),
    ]);
  };
  await db.exec(await readFile('db/house_lab_receipts.sql', 'utf8'));
  const send = async (expected, payload, key) =>
    (
      await db.query('select public.house_lab_finance_command($1,$2,$3) s', [
        expected,
        payload,
        id(key),
      ])
    ).rows[0].s;
  const sync = async (expected = 0, payload = null) =>
    (
      await db.query('select public.house_lab_finance($1,$2) s', [
        expected,
        payload,
      ])
    ).rows[0].s;
  await auth(1);
  await assert.rejects(sync(), /Access denied/);
  await db.exec(
    `reset role;insert into house_lab.finance_grants values ('${id(0)}','${id(1)}',true),('${id(0)}','${id(2)}',true);`,
  );
  await auth(1, 'email');
  await assert.rejects(sync(), /Access denied/);
  await auth(1);
  await assert.rejects(db.exec('select * from house_lab.finance_events'));
  const account = { kind: 'account', name: 'Conta', opening: 200 };
  assert.equal((await sync(0, account)).saved, true);
  await auth(2);
  assert.equal((await sync(0, account)).saved, false);
  const batch = {
    kind: 'batch',
    account: 1,
    source: 'CSV',
    rows: [row],
    skipped: 0,
  };
  await assert.rejects(sync(1, { ...batch, rows: [{ ...row, cents: 1.2 }] }));
  await assert.rejects(sync(1, { ...batch, account: 9 }));
  assert.equal((await sync(1, batch)).saved, true);
  assert.equal((await sync(1, batch)).saved, false);
  await auth(1);
  assert.equal((await sync(2)).events.length, 0);
  assert.equal((await sync(2, { kind: 'undo', target: 2 })).saved, true);
  assert.equal((await sync()).events.length, 3);
  assert.equal((await send(3, batch, 7)).outcome, 'applied-status');
  assert.equal((await send(4, batch, 7)).rev, 4);
  assert.equal((await send(4, null, 7)).outcome, 'applied-status');
  assert.equal((await send(4, null, 8)).outcome, 'cancelled');
  assert.equal((await send(4, batch, 8)).rev, 4);
  assert.equal((await send(3, batch, 9)).outcome, 'rejected');
  assert.equal((await send(4, batch, 9)).rev, 4);
  await assert.rejects(db.exec('select * from house_lab.finance_receipts'));

  await db.exec(
    `reset role; delete from auth.sessions where user_id='${id(1)}'; update house_lab.finance_grants set enabled=false;`,
  );
  await auth(2);
  await assert.rejects(sync(), /Access denied/);
  await db.exec('reset role;update house_lab.finance_grants set enabled=true');
  await auth(1);
  await assert.rejects(sync(), /Access denied/);
  await assert.rejects(send(4, null, 7), /Access denied/);
  await db.exec('reset role');
  assert.equal(
    (await db.query('select * from public.inventory_items')).rows[0].id,
    'unchanged',
  );
});
import {
  cents,
  iso,
  parse,
  review,
  ledger,
  totals,
  example,
} from '../src/money/book.ts';
import { readTable } from '../src/money/files.ts';
import { zipSync, strToU8, zlibSync } from 'fflate';
const row = {
  date: '2027-01-02',
  label: 'Café',
  category: 'Outros',
  cents: -120,
  ref: '',
};
test('cent amounts, dates and repeated statement with identical legitimate payments', () => {
  assert.equal(cents('1.234,50 €'), 123450);
  assert.equal(cents('-0,01'), -1);
  for (const x of ['1.234', '2,001', '2.3.4', '12 USD'])
    assert.throws(() => cents(x));
  assert.throws(() => iso('31/02/2027'));
  const csv =
    'Data;Descrição;Débito;Crédito;Moeda\n02/01/2027;"Café";1,20;;EUR\n02/01/2027;Café;1,20;;EUR\n02/01/2027;Café;1,20;;USD';
  const { rows, errors } = parse(readTable(csv).table, 'CSV');
  assert.deepEqual(rows, [row, row]);
  assert.deepEqual(errors, [4]);
  assert.deepEqual(review(rows, []), ['', '']);
  assert.deepEqual(review(rows, [row]), ['Possível repetição', '']);
  assert.ok(review(rows, rows).every(Boolean));
  assert.deepEqual(review([{ ...row, ref: '2' }], [{ ...row, ref: '1' }]), [
    '',
  ]);
  assert.deepEqual(review([{ ...row, ref: '1' }], [{ ...row, ref: '1' }]), [
    'Repetido',
  ]);
});
test('Excel and simple text PDF read on device', () => {
  const x = zipSync({
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet><row><c r="A1"><v>46389</v></c><c r="B1" t="inlineStr"><is><t>Café</t></is></c><c r="C1"><v>-1.2</v></c></row></worksheet>',
    ),
  });
  assert.equal(parse(readTable(x).table, 'XLSX').rows[0].cents, -120);
  const p = Uint8Array.from([
    ...strToU8(
      '%PDF-1.4\n/ProcSet [/PDF /Text /ImageB]\nendobj\n<< /Filter /FlateDecode >>\nstream\n',
    ),
    ...zlibSync(strToU8('BT (02/01/2027 Loja -1,20) Tj ET')),
    ...strToU8('\nendstream'),
  ]);
  assert.equal(parse(readTable(p).table, 'PDF').rows[0].label, 'Loja');
});
test('transfers net to zero and never affect income or spending', () => {
  const e = example(),
    before = ledger(e);
  const after = ledger([
    ...e,
    { id: 8, op: { kind: 'batch', rows: [row], account: 1, to: 2 } },
  ]);
  assert.equal(
    after.accounts.get(1).balance,
    before.accounts.get(1).balance - 120,
  );
  assert.equal(
    after.accounts.get(2).balance,
    before.accounts.get(2).balance + 120,
  );
  assert.deepEqual(totals(before.lines), totals(after.lines));
});
