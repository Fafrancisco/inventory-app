import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateKeyPairSync,
  sign,
  verify,
  createHash,
  randomBytes,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as core from '@fafrancisco/core';
import * as http from '@fafrancisco/http';
import { fakeFetch } from '@fafrancisco/testing';

const source = readFileSync(
  new URL('../src/money/device.ts', import.meta.url),
  'utf8',
);
const js = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
function harness() {
  const uid = 'sample-owner';
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const pub = publicKey
    .export({ format: 'der', type: 'spki' })
    .toString('base64');
  const lease = { scope: { userId: uid } };
  let current = lease;
  const native = {
    identify: async () => pub,
    sign: async (_, proof) =>
      sign('sha256', Buffer.from(proof), privateKey).toString('base64'),
  };
  const fake = fakeFetch(async (req) => {
    assert.equal(req.method, 'POST');
    assert.equal(req.redirect, 'error');
    assert.equal(req.headers.has('authorization'), false);
    const { proof, signature } = await req.json();
    assert.equal(
      verify(
        'sha256',
        Buffer.from(proof),
        publicKey,
        Buffer.from(signature, 'base64'),
      ),
      true,
    );
    assert.equal(JSON.parse(proof).aud, req.url);
    assert.ok(!proof.includes(uid));
    return Response.json({ ok: true });
  });
  const modules = {
    'react-native': {
      NativeModules: { LabDeviceKeys: native },
      Platform: { OS: 'android', Version: 37 },
    },
    'expo-crypto': {
      getRandomBytes: randomBytes,
      CryptoDigestAlgorithm: { SHA256: 'sha256' },
      digestStringAsync: async (alg, v) =>
        createHash(alg).update(v).digest('hex'),
    },
    '@fafrancisco/core': core,
    '@fafrancisco/http': {
      createHttpClient: (opts) =>
        http.createHttpClient({ ...opts, fetch: fake.fetch }),
    },
    '../google': { currentWorkspace: () => current },
  };
  const exports = {};
  runInNewContext(js, { exports, require: (key) => modules[key] });
  const call = (user = uid) =>
    exports.sendSigned(
      user,
      new AbortController().signal,
      'status',
      {},
      (x) => x,
    );
  return {
    signing: exports.signing,
    call,
    logout: () => {
      current = undefined;
    },
    native,
    fake,
  };
}
test('device client signs distinct requests and sends no bearer credential', async () => {
  const h = harness();
  await h.call();
  await h.call();
  const proofs = await Promise.all(
    h.fake.requests.map(async (r) => JSON.parse((await r.json()).proof)),
  );
  assert.notEqual(proofs[0].nonce, proofs[1].nonce);
});
test('another profile, cancelled prompt or logout during signing never sends', async () => {
  const h = harness();
  await assert.rejects(h.call('other'));
  h.native.sign = async () => {
    assert.ok(h.signing());
    throw Error();
  };
  await assert.rejects(h.call(), /device/);
  assert.equal(h.signing(), false);
  h.native.sign = async () => {
    h.logout();
    return 'stale';
  };
  await assert.rejects(h.call(), /access/);
  assert.equal(h.fake.requests.length, 0);
});
