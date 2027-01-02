import * as SQLite from 'expo-sqlite';
let scope = 'demo';
export let database = SQLite.openDatabaseSync('inventory-local.db');
export let state = SQLite.openDatabaseSync('lab-safety.db');
export function profile() {
  return scope;
}
export function selectProfile(id: string) {
  if (id !== 'demo' && !/^[0-9a-f-]{36}$/.test(id)) throw Error();
  const db = SQLite.openDatabaseSync(
    id === 'demo' ? 'inventory-local.db' : 'inventory-' + id + '.db',
  );
  const safety = SQLite.openDatabaseSync(
    id === 'demo' ? 'lab-safety.db' : 'safety-' + id + '.db',
  );
  safety.execSync(`
 create table if not exists log(id integer primary key, at integer, action text);
 create table if not exists snapshot(id integer primary key check(id=1), at integer, data blob);
 `);
  scope = id;
  database = db;
  state = safety;
}
selectProfile('demo');
