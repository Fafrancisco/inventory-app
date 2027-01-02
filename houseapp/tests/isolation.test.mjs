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
  assert.equal(app.updates.enabled, true);
  assert.equal(app.updates.requestHeaders['expo-channel-name'], 'lab');
  assert.equal(
    app.updates.url,
    'https://u.expo.dev/a7df1392-07ad-4e3f-a712-7070cd78f495',
  );
  assert.equal(app.runtimeVersion, 'house-lab-013');
});

import validate from '../app.config.js';
test('LAB refuses to load another project, runtime or channel', () => {
  const config = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  assert.equal(validate({ config }), config);
  for (const change of [
    { extra: {} },
    { runtimeVersion: 'other' },
    { updates: { ...config.updates, url: 'https://example.com' } },
    {
      updates: {
        ...config.updates,
        requestHeaders: { 'expo-channel-name': 'production' },
      },
    },
  ]) {
    assert.throws(
      () => validate({ config: { ...config, ...change } }),
      /isolation/,
    );
  }
});
