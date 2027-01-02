import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
test('SQL access matrix with synthetic JWT identities and separate households', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$
      select current_setting('request.jwt.claims',true)::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt()->>'sub')::uuid $$;
    grant usage on schema auth to authenticated;
    create table public.households(id uuid primary key);
    create table public.household_members(household_id uuid,user_id uuid,primary key(household_id,user_id));
  `);
  await db.exec(await readFile('db/access.sql', 'utf8'));
  const query = async (sql) => (await db.query(sql)).rows;
  const count = async () =>
    (await query('select * from house_lab.vault')).length;
  async function login(user, session, aal = 'aal2') {
    await db.exec(
      `reset role; set role authenticated; set request.jwt.claims='${JSON.stringify({ sub: id(user), session_id: id(session), aal })}'`,
    );
  }
  await db.exec(`
    insert into households values ('${id(10)}'),('${id(20)}');
    insert into house_lab.modules(household_id) select id from households;
    insert into house_lab.vault select id,'synthetic'::bytea from households;
    insert into household_members values ${[1, 2, 3, 4].map((u) => "('" + id(u === 4 ? 20 : 10) + "','" + id(u) + "')")};
    insert into house_lab.grants select * from household_members where user_id<>'${id(3)}';
    insert into house_lab.devices select user_id,household_id,user_id,'LAB',now()+interval '1 hour',null from house_lab.grants;
    insert into house_lab.devices values ('${id(7)}','${id(10)}','${id(1)}','Tablet',now()+interval '1 hour',null),
    ('${id(8)}','${id(10)}','${id(1)}','Old',now()-interval '1 hour',null);
    set role anon;
  `);
  await assert.rejects(count, /permission denied/);
  await login(1, 1);
  assert.equal(await count(), 0);
  await db.exec('reset role; update house_lab.modules set finance=true');
  for (const [u, s, aal, n] of [
    [1, 1, 'aal2', 1],
    [2, 2, 'aal2', 1],
    [3, 3, 'aal2', 0],
    [4, 4, 'aal2', 1],
    [5, 5, 'aal2', 0],
    [1, 1, 'aal1', 0],
    [1, 8, 'aal2', 0],
    [1, 2, 'aal2', 0],
  ]) {
    await login(u, s, aal);
    const rows = await query('select * from house_lab.vault');
    assert.equal(rows.length, n);
    if (n) assert.equal(rows[0].household_id, id(u === 4 ? 20 : 10));
    await assert.rejects(
      db.exec('update house_lab.modules set finance=true'),
      /permission denied/,
    );
    await assert.rejects(
      db.exec('delete from house_lab.vault'),
      /permission denied/,
    );
  }
  await login(1, 1);
  const revoke = async (s) =>
    (await query("select house_lab.revoke_device('" + id(s) + "') as ok"))[0]
      .ok;
  assert.equal(await revoke(2), false);
  assert.equal(await revoke(7), true);
  assert.equal(
    (await query("select * from house_lab.events where action='revoked'"))
      .length,
    1,
  );
  await login(1, 7);
  assert.equal(await count(), 0);
  await login(2, 2);
  assert.equal(await count(), 1);
  await db.exec(
    "reset role;delete from household_members where user_id='" + id(2) + "'",
  );
  await login(2, 2);
  assert.equal(await count(), 0);
});

import { randomBytes } from 'node:crypto';
import { backup, restore } from '../db/backup.mjs';
test('encrypted restore preserves records but never reactivates devices or finance', async (t) => {
  const db = new PGlite();
  await db.exec(`
    create schema house_lab;
    create table house_lab.modules(finance boolean);
    insert into house_lab.modules values(true);
    create table house_lab.devices(revoked_at timestamptz);
    insert into house_lab.devices values(null);
    create table house_lab.events(action text);
    insert into house_lab.events values ('recovery fixture');
  `);
  const key = randomBytes(32);
  const file = await backup(db, key);
  await db.close();
  await assert.rejects(restore(file, randomBytes(32)));
  const altered = Buffer.from(file);
  altered[55] ^= 1;
  await assert.rejects(restore(altered, key));
  const copy = await restore(file, key);
  t.after(() => copy.close());
  assert.deepEqual(
    (
      await copy.query(
        'select action,finance,revoked_at is not null as revoked from house_lab.events,house_lab.modules,house_lab.devices',
      )
    ).rows,
    [{ action: 'recovery fixture', finance: false, revoked: true }],
  );
});
