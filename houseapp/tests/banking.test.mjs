import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createHash,
  generateKeyPairSync,
  randomUUID,
  verify,
} from 'node:crypto';
import { fakeFetch } from '@fafrancisco/testing';
import {
  bankURL,
  normalize,
  validOrigin,
  institutions,
  demoPanel,
} from '../src/money/ais.ts';
import { service, upstream, authorized, cleanup } from '../banking/service.mjs';
import worker from '../banking/worker.mjs';
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const token = '9'.repeat(64),
  origin = 'https://ais.sample.workers.dev',
  callback = origin + '/callback';
const env = {
  APP_ID: randomUUID(),
  PRIVATE_KEY: privateKey,
  PAIR_HASH: createHash('sha256').update(token).digest('hex'),
  DATA_KEY: 'ab'.repeat(32),
  ORIGIN: origin,
  MODE: 'PERSONAL_FREE_AIS',
};
const item = {
  transaction_amount: { currency: 'EUR', amount: '7.25' },
  booking_date: '2027-01-01',
  credit_debit_indicator: 'DBIT',
  status: 'BOOK',
};
const make = (action, bank = 'ActivoBank', credential = token) =>
  new Request(origin + '/v1', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + credential },
    body: JSON.stringify({ action, bank }),
  });
function fixture() {
  const mem = new Map();
  const db = {
    get: (k) => mem.get(k),
    put: (k, v) => mem.set(k, v),
    delete: (k) => mem.delete(k),
    setAlarm: () => {},
  };
  const id = randomUUID(),
    sid = randomUUID();
  let auth,
    ts = Date.now(),
    confirmed = true,
    bad = false,
    services = ['AIS'];
  const events = [];
  const fake = fakeFetch(async (req) => {
    const u = new URL(req.url);
    events.push(req.method + ' ' + u.pathname);
    assert.equal(u.origin, 'https://api.enablebanking.com');
    const [h, p, s] = req.headers.get('authorization').slice(7).split('.');
    assert.ok(
      verify(
        'RSA-SHA256',
        Buffer.from(h + '.' + p),
        publicKey,
        Buffer.from(s, 'base64url'),
      ),
    );
    if (u.pathname === '/application')
      return Response.json({
        active: confirmed,
        kid: env.APP_ID,
        services,
        redirect_urls: [callback],
        environment: 'PRODUCTION',
      });
    if (u.pathname === '/aspsps') {
      assert.equal(u.searchParams.get('service'), 'AIS');
      assert.equal(u.searchParams.get('psu_type'), 'personal');
      const country = u.searchParams.get('country');
      const names =
        country === 'PT'
          ? ['Activo Bank', 'Bankinter', 'Banco Comercial Portugues']
          : ['Trade Republic'];
      return Response.json({
        aspsps: names.map((name) => ({
          name,
          country,
          psu_types: ['personal'],
          maximum_consent_validity: 15552000,
        })),
      });
    }
    if (u.pathname === '/auth') {
      auth = await req.json();
      return Response.json({
        url: 'https://auth.enablebanking.com/ais/start?sessionid=' + sid,
      });
    }
    if (u.pathname === '/sessions')
      return Response.json({
        session_id: sid,
        aspsp: auth.aspsp,
        accounts: [{ uid: id }],
        psu_type: 'personal',
        access: { valid_until: new Date(ts + 86400000).toISOString() },
      });
    if (u.pathname === '/sessions/' + sid && req.method === 'DELETE')
      return new Response(null, { status: 204 });
    if (u.pathname === '/accounts/' + id + '/balances')
      return Response.json({
        balances: [
          {
            balance_type: 'CLAV',
            balance_amount: { currency: 'EUR', amount: '110.20' },
          },
        ],
      });
    if (u.pathname === '/accounts/' + id + '/transactions') {
      if (bad) return new Response('', { status: 429 });
      assert.equal(u.searchParams.get('transaction_status'), 'BOOK');
      return Response.json({
        transactions: [item, item],
        continuation_key: 'next',
      });
    }
    throw Error('unexpected path');
  });
  const call = (req) => service(req, env, db, upstream(env, fake.fetch), ts);
  const complete = () =>
    call(new Request(callback + '?code=x&state=' + auth.state));
  return {
    withPIS: () => services.push('PIS'),
    db,
    mem,
    call,
    events,
    complete,
    auth: () => auth,
    tick: (n) => (ts += n),
    disable: () => (confirmed = false),
    limit: () => (bad = true),
  };
}
test('bank origin, pairing, inactive apps, unexpected actions and fake callbacks fail closed', async () => {
  for (const bad of [
    'https://x.workers.dev.example.org',
    'http://x.y.workers.dev',
    'https://x.y.workers.dev/a',
  ])
    assert.throws(() => validOrigin(bad));
  for (const bad of [
    'https://auth.enablebanking.com/payments',
    'https://auth.enablebanking.com.example.org/ais/',
  ])
    assert.throws(() => bankURL(bad));
  assert.equal(
    authorized(make('status', undefined, '1'.repeat(64)), env),
    false,
  );
  assert.equal(
    (await worker.fetch(make('status', undefined, 'x'), env)).status,
    403,
  );
  const f = fixture();
  await assert.rejects(f.call(make('pay')));
  await assert.rejects(f.call(make('connect', 'Millennium BCP')));
  await assert.rejects(f.call(new Request(callback + '?state=no&code=x')));
  assert.deepEqual(f.events, []);
  f.disable();
  await assert.rejects(f.call(make('connect')), /config/);
  assert.deepEqual(f.events, ['GET /application']);
});
for (const bank of institutions)
  test(
    'personal AIS · ' +
      bank +
      ' · consent, snapshot, deduplication, quota and disconnect',
    async () => {
      const f = fixture(),
        call = (a) => f.call(make(a, bank));
      assert.deepEqual((await call('catalogue')).supported, institutions);
      await call('connect');
      const a = f.auth();
      assert.equal(a.aspsp.country, bank === 'Trade Republic' ? 'DE' : 'PT');
      assert.equal(a.psu_type, 'personal');
      assert.equal(a.access.transactions, true);
      assert.equal(a.access.balances, true);
      assert.equal(a.redirect_url, callback);
      await assert.rejects(
        f.call(new Request(callback + '?code=x&state=wrong')),
      );
      await f.complete();
      await assert.rejects(f.complete());
      const x = (await call('refresh')).links[0];
      assert.equal(x.accounts[0].balance.minor, 11020);
      assert.equal(x.accounts[0].rows.length, 2);
      assert.equal(x.accounts[0].partial, true);
      assert.ok(!JSON.stringify([...f.mem]).includes('11020'));
      assert.equal(JSON.stringify(x).includes('sid'), false);
      await assert.rejects(call('refresh'), /quota/);
      for (let i = 0; i < 3; i++) {
        f.tick(61000);
        assert.equal(
          (await call('refresh')).links[0].accounts[0].rows.length,
          2,
        );
      }
      f.tick(61000);
      await assert.rejects(call('refresh'), /quota/);
      assert.deepEqual((await call('revoke')).links, []);
      assert.ok(!f.mem.has(bank));
      assert.ok(!f.events.some((s) => s.includes('payment')));
      assert.deepEqual(
        f.events
          .filter((s) => !s.startsWith('GET '))
          .map((s) => s.split('/').slice(0, 2).join('/')),
        ['POST /auth', 'POST /sessions', 'DELETE /sessions'],
      );
    },
  );
test('rate limit and expiry never turn an incomplete snapshot into a zero balance', async () => {
  const f = fixture();
  await f.call(make('connect'));
  await f.complete();
  f.limit();
  const x = (await f.call(make('refresh'))).links[0];
  assert.equal(x.problem, 'quota');
  assert.equal(x.updated, 0);
  f.tick(86400001);
  assert.deepEqual((await f.call(make('status'))).links, []);
  await f.call(make('connect'));
  f.tick(601000);
  await assert.rejects(f.complete(), /state/);
  await cleanup(f.db, env);
});
test('ambiguous records remain distinct, unsupported amounts and pending entries are flagged', () => {
  const named = { ...item, entry_reference: 'a' };
  const a = normalize(
    [],
    [
      named,
      named,
      item,
      item,
      { ...item, status: 'PDNG' },
      { ...item, transaction_amount: { currency: 'EUR', amount: '1.007' } },
    ],
  );
  assert.equal(a.rows.length, 3);
  assert.equal(a.rows[0].minor, -725);
  assert.equal(a.skipped, 2);
  assert.equal(a.duplicates, 1);
  assert.equal(a.balance, null);
  assert.equal(
    demoPanel().links[2].accounts[0].rows[0].description,
    'Sem descrição do banco',
  );
});

test('credentials that also authorize payments are refused', async () => {
  const f = fixture();
  f.withPIS();
  await assert.rejects(f.call(make('connect')), /config/);
  assert.deepEqual(f.events, ['GET /application']);
});
test('63 booked entries without descriptions, including alternate dates and trailing zeroes', () => {
  const rows = Array.from({ length: 63 }, (_, i) => ({
    ...item,
    entry_reference: String(i),
    transaction_amount: { currency: 'EUR', amount: '12.340000' },
    booking_date: i % 3 === 0 ? '2027-01-01T22:00:00-03:00' : undefined,
    transaction_date: i % 3 === 1 ? '2027-01-01' : undefined,
    value_date: '2027-01-02',
  }));
  const p = normalize([], rows);
  assert.equal(p.rows.length, 63);
  assert.equal(p.skipped, 0);
  assert.ok(
    p.rows.every(
      (r) => r.minor === -1234 && r.description === 'Sem descrição do banco',
    ),
  );
  assert.equal(p.rows.filter((r) => r.dateKind === 'value').length, 21);
  assert.equal(
    p.rows.filter((r) => !r.dateKind && r.date === '2027-01-01').length,
    21,
  );
});
test('unverified directions and statuses, precision and bad dates are not invented', () => {
  const p = normalize(
    [],
    [
      { ...item, status: undefined },
      { ...item, status: 'PDNG' },
      { ...item, credit_debit_indicator: undefined },
      { ...item, transaction_amount: { currency: 'USD', amount: '1.00700' } },
      { ...item, booking_date: '2027-02-29' },
      { ...item, transaction_amount: { currency: 'JPY', amount: '9' } },
    ],
  );
  assert.deepEqual(p.rejected, {
    status: 1,
    pending: 1,
    direction: 1,
    amount: 1,
    date: 1,
    currency: 1,
  });
  assert.equal(p.skipped, 6);
  assert.equal(p.rows.length, 0);
});
