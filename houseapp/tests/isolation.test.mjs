import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

test('reject inherited endpoints and keep production adapters out of LAB', () => {
  for (const name of [
    'EXPO_PUBLIC_API_URL',
    'EXPO_PUBLIC_SUPABASE_URL',
    'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  ]) {
    const result = spawnSync(process.execPath, ['prepare.mjs'], {
      env: { ...process.env, [name]: 'invalid' },
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Remove remote settings/);
  }
  const modules = readdirSync('src/inventory');
  assert(modules.includes('local-app.tsx'));
  assert(
    !modules.some((name) => /^(auth|remote|shared-app|api-url)\./.test(name)),
  );
  const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  assert.equal(app.updates.enabled, false);
  assert(!app.extra?.eas?.projectId);
});
