import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { randomBytes } from 'node:crypto';
import * as fflate from 'fflate';
test('private envelope round trip, wrong key, cross-user replay, revision and conflict', async () => {
  let rev = 0,
    box = null;
  const modules = {
    fflate,
    'expo-crypto': {
      getRandomBytes: randomBytes,
      AESEncryptionKey: {
        import: (k) =>
          crypto.subtle.importKey(
            'raw',
            Buffer.from(k, 'hex'),
            'AES-GCM',
            false,
            ['encrypt', 'decrypt'],
          ),
      },
      AESSealedData: { fromCombined: (x) => x },
      async aesEncryptAsync(data, key) {
        const iv = randomBytes(12);
        const buf = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          key,
          data,
        );
        return { combined: () => Buffer.concat([iv, Buffer.from(buf)]) };
      },
      aesDecryptAsync: (buf, key) =>
        crypto.subtle
          .decrypt(
            { name: 'AES-GCM', iv: buf.slice(0, 12) },
            key,
            buf.slice(12),
          )
          .then((b) => new Uint8Array(b)),
    },
    '@fafrancisco/auth-expo': { secureStorage: () => ({}) },
    '../google': {
      async exchangeVault(uid, expected, payload) {
        if (payload) {
          if (rev !== expected) throw Error('conflict');
          rev++;
          box = payload;
        }
        return { box, rev };
      },
    },
  };
  const api = {};
  runInNewContext(
    ts.transpileModule(readFileSync('src/money/vault.ts', 'utf8'), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText,
    { exports: api, require: (k) => modules[k] ?? {}, Uint8Array },
  );
  const k = api.newKey();
  assert.equal(k.length, 64);
  await api.writeVault('owner', k, 0, { test: 'example' });
  assert.equal((await api.readVault('owner', k)).folders.test, 'example');
  await assert.rejects(api.writeVault('owner', k, 0, {}), /conflict/);
  await assert.rejects(api.readVault('other', k), /key/);
  await assert.rejects(api.readVault('owner', api.newKey()), /key/);
  rev++;
  await assert.rejects(api.readVault('owner', k), /key/);
});
