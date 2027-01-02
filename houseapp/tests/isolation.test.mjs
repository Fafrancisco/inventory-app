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
  assert.equal(app.runtimeVersion, 'house-lab-014');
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

import { checkAndroid } from '../scripts/compatibility.mjs';
import { createScopedCache } from '@fafrancisco/storage';
import { memoryStorage, deferred } from '@fafrancisco/testing';
test('release rejects native module drift and mismatched Expo identities', () => {
  const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  assert.equal(checkAndroid(app, lock).channel, 'lab');
  assert.throws(() => checkAndroid({ ...app, runtimeVersion: 'wrong' }, lock));
  assert.throws(() =>
    checkAndroid({ ...app, android: { package: 'pt.example.live' } }, lock),
  );
  lock.packages['node_modules/react-native'].version = '0.88.1';
  assert.throws(() => checkAndroid(app, lock), /fingerprint/);
});
test('disposable counts are isolated, expire, and cannot return after logout', async () => {
  const storage = memoryStorage();
  const controller = new AbortController();
  let now = 1;
  const cache = (userId) =>
    createScopedCache({
      storage,
      lease: {
        scope: {
          userId,
          workspaceId: 'house_lab',
          appId: 'pt.fafrancisco.houseapp.lab',
          environment: 'staging',
        },
        isCurrent: () => true,
        signal: controller.signal,
      },
      purpose: 'inventory-counts',
      schema: 1,
      ttlMs: 300000,
      now: () => now,
      decode: (x) => x,
    });
  const first = cache('first');
  await first.write([1, 2]);
  assert.equal((await cache('other').read()).reason, 'empty');
  assert.deepEqual((await first.read()).value, [1, 2]);
  now += 300000;
  assert.equal((await first.read()).reason, 'expired');
  const pause = deferred(),
    started = deferred(),
    read = storage.read;
  storage.read = async (key) => {
    started.resolve();
    await pause.promise;
    return read(key);
  };
  const late = first.read();
  await started.promise;
  controller.abort();
  pause.resolve();
  assert.equal((await late).reason, 'stale');
});
