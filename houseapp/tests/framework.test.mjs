import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
const ports = {};
for (const name of [
  'commands',
  'http',
  'core',
  'auth',
  'auth-expo',
  'workspace',
  'sync',
]) {
  const key = '@fafrancisco/' + name;
  ports[key] = await import(key);
}
let financeRevision = 0;
const ledger = [],
  receipts = new Set();
let revision = 3;
const js = ts.transpileModule(fs.readFileSync('src/google.ts', 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
let challenge,
  passed = [],
  browser = 'login';

const id = crypto.randomUUID();
const fakeFetch = async (input, init) => {
  const url = new URL(input);
  const send = (x) =>
    new Response(JSON.stringify(x), {
      headers: { 'Content-Type': 'application/json' },
    });
  passed.push(url.pathname + url.search);
  if (url.pathname === '/auth/v1/token') {
    const grant = JSON.parse(init.body);
    assert.equal(grant.auth_code, 'simulated');
    assert.equal(
      createHash('sha256').update(grant.code_verifier).digest('base64url'),
      challenge,
    );
    return send({
      access_token: 'test-session',
      refresh_token: 'test-refresh',
      expires_in: 3600,
      token_type: 'bearer',
      user: { id },
    });
  }
  assert.equal(
    new Headers(init.headers).get('authorization'),
    'Bearer test-session',
  );
  if (
    url.pathname === '/rest/v1/rpc/house_lab_finance_command' ||
    url.pathname === '/rest/v1/rpc/house_lab_finance'
  ) {
    const { request_id } = JSON.parse(init.body);

    const { expected, payload } = JSON.parse(init.body);
    if (payload) {
      assert.ok(request_id);
      assert.equal(expected, financeRevision);
      ledger.push({ id: ++financeRevision, op: payload });
      receipts.add(request_id);
      if (financeRevision === 2) return new Response('lost', { status: 500 });
    } else if (request_id) assert.ok(receipts.has(request_id));

    return send({
      uid: id,
      rev: financeRevision,
      requestId: request_id,
      outcome: request_id ? 'applied-status' : undefined,
      saved: !!payload,
      events: ledger.slice(expected),
    });
  }
  if (url.pathname === '/rest/v1/rpc/house_lab_sync')
    return send({ uid: id, rev: revision, body: null, saved: false });
  assert.equal(url.pathname + url.search, '/auth/v1/logout?scope=local');
  return new Response(null, { status: 204 });
};
const values = new Map();
const mock = (name) => {
  if (name === 'expo-crypto') return { randomUUID: () => crypto.randomUUID() };
  if (name === 'react-native')
    return {
      AppState: {
        currentState: 'active',
        addEventListener: () => ({ remove() {} }),
      },
    };
  if (ports[name]) return ports[name];
  if (name === 'expo-secure-store')
    return {
      getItemAsync: async (k) => values.get(k) ?? null,
      setItemAsync: async (k, v) => values.set(k, v),
      deleteItemAsync: async (k) => values.delete(k),
    };

  if (name === 'expo-web-browser')
    return {
      maybeCompleteAuthSession() {},
      openAuthSessionAsync: async (url, to) => {
        let q = new URL(url).searchParams;
        assert.equal(q.get('provider'), 'google');
        assert.equal(to, 'houseapp-lab://auth/callback');
        assert.equal(q.get('redirect_to'), to);
        assert.equal(q.get('code_challenge_method'), 's256');
        challenge = q.get('code_challenge');
        if (browser === 'cancel') return { type: 'cancel' };
        if (browser === 'invalid')
          return {
            type: 'success',
            url: 'other://auth/callback?code=simulated',
          };
        return { type: 'success', url: to + '?code=simulated' };
      },
    };
  if (
    [
      'expo-crypto',
      'fast-text-encoding',
      'react-native-url-polyfill/auto',
    ].includes(name)
  )
    return {};
  throw Error(name);
};

function boot() {
  const impl = {};
  new Function('require', 'exports', js)(mock, impl);
  return impl;
}
test('real framework + Supabase SDK with simulated Android, OAuth and RPC', async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const first = boot();
  browser = 'invalid';
  await assert.rejects(first.signInWithGoogle(), /callback/);
  browser = 'cancel';
  await assert.rejects(first.signInWithGoogle(), /cancelled/);
  browser = 'login';
  await first.signInWithGoogle();
  assert.equal(await first.hasSession(), true);
  assert.equal((await first.openHouse()).uid, id);
  assert.equal((await first.request(1, null)).rev, 3);
  assert.throws(() => first.openLedger('other'), /access/);
  const port = first.openLedger(id);
  assert.equal((await port.run(null)).rev, 0);
  assert.equal(
    (await port.run({ kind: 'account', name: 'Test', opening: 0 })).saved,
    true,
  );
  assert.equal((await port.run(null)).rev, 1);
  await assert.rejects(
    port.run({ kind: 'account', name: 'Private sample', opening: 350 }),
    /sync/,
  );
  assert.equal(
    [...values.values()].some((x) => x.includes('Private sample')),
    false,
  );
  port.dispose();
  const restored = first.openLedger(id);
  const resolved = await restored.run(null);
  assert.equal(resolved.recovered, 'applied');
  assert.equal(resolved.events.length, 2);
  assert.equal(financeRevision, 2);
  restored.dispose();
  revision = 2;
  await assert.rejects(first.request(3, null), /sync|stale/);
  revision = 4;
  first.closeHouse();
  await assert.rejects(port.run(null), /access/);
  port.dispose();
  await assert.rejects(first.request(null, null), /access/);
  const saved = Array.from(values.values()).find((v) =>
    v.includes('test-refresh'),
  );
  assert.ok(saved);
  await first.logout();
  assert.equal(await first.hasSession(), false);
  values.set('house-lab-session-v2', saved);
  const second = boot();
  assert.equal(await second.hasSession(), true);
  assert.equal((await second.openHouse()).uid, id);
  assert(!values.has('house-lab-session-v2'));
  await second.logout();
  assert.equal(await second.hasSession(), false);
  assert.equal(passed.filter((x) => x.startsWith('/auth/v1/token')).length, 1);
  assert.equal(
    passed.filter((x) => x === '/auth/v1/logout?scope=local').length,
    2,
  );
});
