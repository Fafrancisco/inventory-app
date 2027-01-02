import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { randomBytes } from 'node:crypto';
import * as ais from '../src/money/ais.ts';
function load(name, modules, extras = {}) {
  const src = readFileSync('src/money/' + name, 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  const exports = {};
  runInNewContext(js, {
    exports,
    require: (key) => modules[key] ?? {},
    TextEncoder,
    TextDecoder,
    AbortController,
    setTimeout,
    clearTimeout,
    ...extras,
  });
  return exports;
}
test('view cache requires same device, consent, timestamp and fresh server key', async () => {
  const api = {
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
    AESSealedData: { fromCombined: (b) => b },
    aesEncryptAsync: async (data, key) => {
      const iv = randomBytes(12);
      const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        data,
      );
      return { combined: () => Buffer.concat([iv, Buffer.from(encrypted)]) };
    },
    aesDecryptAsync: async (box, key) =>
      new Uint8Array(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: box.subarray(0, 12) },
          key,
          box.subarray(12),
        ),
      ),
  };
  const { restore, purgeBanks } = load('bankMemory.ts', { 'expo-crypto': api });
  const now = Date.now(),
    viewKey = randomBytes(32).toString('hex');
  async function show(accounts = [], device = 'a', args = {}) {
    const l = {
      bank: 'Bankinter',
      updated: now,
      until: now + 86400000,
      count: 1,
      viewKey,
      accounts,
      ...args,
    };
    await restore({ links: [l] }, device, () => true);
    assert.ok(!('viewKey' in l));
    return l.accounts.length;
  }
  try {
    await show([{}]);
    assert.equal(await show(), 1);
    assert.equal(await show([], 'a', { viewKey: undefined }), 0);
    assert.equal(await show([], 'a', { viewKey: 'b'.repeat(64) }), 0);
    await show([{}]);
    assert.equal(await show([], 'b'), 0);
    await show([{}]);
    assert.equal(await show([], 'a', { until: now - 1 }), 0);
    await show([{}]);
    assert.equal(await show([], 'a', { updated: now - 21600001 }), 0);
    await show([{}]);
    purgeBanks();
    assert.equal(await show(), 0);
  } finally {
    purgeBanks();
  }
});
test('opening Banks automatically signs once, never auto-enrols or retries on cancel, ignores demo', async () => {
  for (const mode of ['member', 'cancel', 'demo', 'unregistered']) {
    let setup,
      requests = [],
      writes = 0;
    const id = 'a'.repeat(64);
    const jsx = (type, props) => props;
    const modules = {
      react: {
        useRef: (current) => ({ current }),
        useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
        useEffect: (fn) => {
          setup = fn;
        },
      },
      'react/jsx-runtime': { jsx, jsxs: jsx },
      './ais': ais,
      './picker': {},
      '../controls': { UI: {} },
      '../inventory/theme': { s: {}, theme: {} },
      '../google': { currentWorkspace: () => ({ scope: { userId: mode } }) },
      '@fafrancisco/auth-expo': {
        secureStorage: () => ({
          read: async () => null,
          write: async () => writes++,
          remove: async () => {},
        }),
      },
      './bankMemory': { restore: async () => {}, purgeBanks: () => {} },
      './device': {
        identity: async () => ({ id }),
        sendSigned: async (uid, signal, action, args, decode) => {
          requests.push(action);
          if (mode === 'cancel') throw Error('device');
          return decode(
            mode === 'unregistered'
              ? { problem: mode }
              : {
                  security: { id, devices: [id], pending: [], audit: [] },
                  links: [],
                  supported: [],
                },
          );
        },
      },
    };
    const { Banks } = load('Banks.tsx', modules, {
      setInterval: () => 1,
      clearInterval: () => {},
    });
    Banks({ uid: mode });
    const cleanup = setup();
    await new Promise((resolve) => setImmediate(resolve));
    cleanup();
    assert.deepEqual(requests, mode === 'demo' ? [] : ['open']);
    assert.equal(writes, mode === 'member' ? 1 : 0);
  }
});
test('manual button ignores legacy counters and automatic schedule, honours only external manual deadlines', () => {
  const next = Date.now() + 86400000;
  assert.equal(ais.manualDeadline({ next }), 0);
  assert.equal(
    ais.manualDeadline({ next: 0, autoNext: next, problem: 'quota' }),
    0,
  );
  assert.equal(ais.manualDeadline({ next, autoNext: 0 }), next);
  assert.equal(ais.manualDeadline({ next: NaN, autoNext: 0 }), 0);
});
test('mobile app and browser use distinct launchers; desktop and unexpected origins never launch on phone', async () => {
  const calls = [];
  const { launch } = load('authorize.ts', {
    './ais': ais,
    'react-native': {
      Linking: { openURL: async (url) => calls.push(['app', url]) },
    },
    'expo-web-browser': {
      openBrowserAsync: async (url) => {
        calls.push(['browser', url]);
        return { type: 'opened' };
      },
    },
  });
  const url = 'https://auth.enablebanking.com/ais/start';
  await launch(url, 'app');
  await launch(url, 'browser');
  await assert.rejects(launch(url, 'desktop'));
  await assert.rejects(launch('https://example.com/ais/start', 'browser'));
  assert.deepEqual(calls, [
    ['app', url],
    ['browser', url],
  ]);
});
test('PC status uses a separate opaque token, validates bank and never requests account data', async () => {
  const d = {
    watch: 'a'.repeat(64),
    bank: 'Bankinter',
    code: 'ABCDEFGH2345',
    expires: Date.now() + 180000,
    until: 0,
  };
  d.until = d.expires + 420000;
  let phase = 'waiting';
  const { desktopInfo, checkPhase } = load('authorize.ts', {
    './ais': ais,
    './device': { endpoint: 'https://test.workers.dev' },
    '@fafrancisco/http': {
      createHttpClient: () => ({
        request: async ({ path, method, body, decode }) => {
          assert.equal(path, '/pc/state');
          assert.equal(method, 'POST');
          assert.deepEqual(Object.keys(body), ['watch']);
          assert.equal(body.watch, d.watch);
          return { ok: true, value: decode({ phase }) };
        },
      }),
    },
  });
  assert.equal(desktopInfo(d, d.bank).code, d.code);
  assert.throws(() => desktopInfo(d, 'ActivoBank'));
  assert.throws(() => desktopInfo({ ...d, code: 'bad' }));
  assert.throws(() => desktopInfo({ ...d, watch: d.code }));
  for (phase of ['waiting', 'claimed', 'done', 'closed'])
    assert.equal(
      await checkPhase(d.watch, new AbortController().signal),
      phase,
    );
  phase = 'unexpected';
  await assert.rejects(checkPhase(d.watch, new AbortController().signal));
});
