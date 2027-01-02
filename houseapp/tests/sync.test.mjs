import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { combine, canonical } from '../src/merge.ts';
const item = (id, quantity) => ({
  id,
  name: id,
  quantity,
  unit: 'un',
  minimum: 0,
  location: 'Casa',
  archived_at: null,
});
const doc = (a = 1, b = 1) =>
  canonical({
    items: [item('A', a), item('B', b)],
    products: [],
    requests: [],
    locations: [],
  });
test('disjoint edits are combined, same item requires a decision, deletion is kept', () => {
  const merge = combine(doc(), doc(2), doc(1, 3));
  assert.deepEqual(merge.result, doc(2, 3));
  assert.deepEqual(merge.conflicts, []);
  assert.deepEqual(combine(doc(), doc(3), doc(2), 'local').conflicts, ['A']);
  assert.deepEqual(combine(doc(), doc(3), doc(2), 'remote').result, doc(2));
  const deleted = doc();
  deleted.items.pop();
  assert.deepEqual(combine(doc(), deleted, doc(2)).result.items, [
    item('A', 2),
  ]);
});
test('an article and barcode changes conflict as a group', () => {
  const p = {
    barcode: '123',
    item_id: 'A',
    name: 'A',
    brand: '',
    package_label: '',
    quantity: 1,
  };
  const local = { ...doc(), products: [p] };
  const result = combine(doc(), local, doc(3), 'remote');
  assert.deepEqual(result.conflicts, ['A']);
  assert.deepEqual(result.result, doc(3));
});
test('two Google sessions, stale write, invalid stock, logout, membership revocation and no production writes', async (t) => {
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
  await db.exec(await readFile('db/house_lab_sync.sql', 'utf8'));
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
  const sync = async (rev = null, data = null) =>
    (
      await db.query('select public.house_lab_sync($1,$2) s', [
        rev,
        data ? JSON.stringify(data) : null,
      ])
    ).rows[0].s;
  await auth(1);
  assert.equal((await sync()).rev, 1);
  await assert.rejects(
    db.query('select * from house_lab.shared_state'),
    /permission/,
  );
  assert.equal((await sync(1, doc())).saved, true);
  await auth(2);
  const collision = await sync(1, doc(3));
  assert.equal(collision.saved, false);
  assert.deepEqual(collision.body, doc());
  assert.equal((await sync(2)).body, null);
  assert.equal((await sync(2, doc(2))).saved, true);
  await auth(1);
  assert.deepEqual((await sync()).body, doc(2));
  await assert.rejects(sync(3, doc(-1)), /quantity/);
  await auth(3);
  await assert.rejects(sync(), /denied/);
  await auth(1, 'email');
  await assert.rejects(sync(), /denied/);
  await db.exec(
    `reset role;delete from auth.sessions where user_id='${id(1)}';delete from public.household_members where user_id='${id(2)}'`,
  );
  for (const n of [1, 2]) {
    await auth(n);
    await assert.rejects(sync(), /denied/);
  }
  await db.exec('reset role;set role anon');
  await assert.rejects(sync(), /permission/);
  await db.exec('reset role');
  assert.deepEqual(
    (await db.query('select * from public.inventory_items')).rows,
    [{ id: 'unchanged' }],
  );
});
