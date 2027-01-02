// Materialize the local-only dependency graph at install time. Never ship
// a second maintained copy, a mobile .env, a remote adapter or an EAS config.
import {
  readFileSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { strict as assert } from 'node:assert';
const config = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const live = JSON.parse(readFileSync('../mobile/app.json', 'utf8')).expo;
assert.equal(config.android.package, 'pt.fafrancisco.houseapp.lab');
assert.notEqual(live.android.package, config.android.package);
assert.equal(config.scheme, 'houseapp-lab');
assert.notEqual(live.scheme, config.scheme);
assert.deepEqual(config.updates, {
  enabled: false,
  checkAutomatically: 'NEVER',
});
assert.equal(config.android.allowBackup, false);
assert(!config.extra && !existsSync('eas.json'));
for (const k of Object.keys(process.env)) {
  if (/^EXPO_PUBLIC_.*(SUPABASE|API_URL|PRODUCTION)/.test(k))
    throw Error('Remove remote settings before running LAB.');
}
const out = 'src/inventory';
rmSync(out, { force: true, recursive: true });
mkdirSync(out, { recursive: true });
const seen = new Set();
function include(name) {
  if (seen.has(name)) return;
  seen.add(name);
  assert.match(name, /^[a-z0-9-]+$/);
  assert(!['shared-app', 'remote', 'auth', 'api-url'].includes(name));
  const file = ['.ts', '.tsx']
    .map((ext) => name + ext)
    .find((f) => existsSync('../mobile/src/' + f));
  assert(file, name);
  const source = readFileSync('../mobile/src/' + file, 'utf8');
  assert(!/EXPO_PUBLIC_|supabase-js|\.\.\//.test(source), name);
  let output = source;
  if (name === 'storage') {
    const original =
      "const database = SQLite.openDatabaseSync('inventory-local.db');";
    assert(source.includes(original));
    output = source
      .replace(original, "import { database } from '../profile';")
      .replace("import * as SQLite from 'expo-sqlite';", '');
  }
  writeFileSync(out + '/' + file, output);
  for (const [, dep] of source.matchAll(/['"]\.\/([a-z0-9-]+)['"]/g))
    include(dep);
}
include('local-app');
