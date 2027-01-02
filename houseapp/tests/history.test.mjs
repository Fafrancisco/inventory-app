import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { randomBytes } from 'node:crypto';
import * as domain from '../src/money/consolidate.ts';
import * as ais from '../src/money/ais.ts';
test('sealed persistence and signed resume are isolated and revocation removes the record', async () => {
  const keys = new Map(),
    db = new Map(),
    uid = 'profile',
    device = 'a'.repeat(64),
    bank = 'Bankinter';
  const modules = {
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
    '@fafrancisco/auth-expo': {
      secureStorage: () => ({
        read: (k) => keys.get(k),
        write: (k, v) => keys.set(k, v),
        remove: (k) => keys.delete(k),
      }),
    },
    '../profile': {
      profile: () => uid,
      state: {
        execSync() {},
        getFirstSync: (sql, k) => db.get(k),
        runSync: (sql, k, box) => (box ? db.set(k, { box }) : db.delete(k)),
      },
    },
    './consolidate': domain,
    './ais': ais,
  };
  const api = {};
  runInNewContext(
    ts.transpileModule(readFileSync('src/money/history.ts', 'utf8'), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText,
    {
      exports: api,
      require: (k) => modules[k] ?? {},
      TextDecoder,
      TextEncoder,
    },
  );
  const link = {
    bank,
    count: 1,
    updated: Date.now(),
    until: Date.now() + 86400000,
    accounts: [
      {
        scope: 'b'.repeat(32),
        balance: null,
        rows: [
          {
            date: domain.dateOf(Date.now()),
            minor: 400,
            currency: 'EUR',
            description: 'private sample',
          },
        ],
      },
    ],
  };
  const sync = (x, proof = 'one', id = device) =>
    api.updateHistory(
      { links: x ? [x] : [] },
      uid,
      id,
      new Map([[bank, proof]]),
      () => true,
    );
  assert.equal((await sync(link)).failed, false);
  assert.equal(db.size, 1);
  assert.equal([...db.values()][0].box.includes('private sample'), false);
  const empty = { ...link, accounts: [] };
  await sync(empty, 'wrong');
  await sync(empty, 'one', 'c'.repeat(64));
  assert.equal(empty.accounts.length, 0);
  await sync(empty);
  assert.equal(empty.accounts[0].rows[0].description, 'private sample');
  await assert.rejects(
    api.updateHistory({ links: [link] }, uid, device, new Map(), () => false),
  );
  await sync(null);
  assert.equal(db.size, 0);
  assert.equal(keys.size, 0);
});
