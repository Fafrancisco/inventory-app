import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregate,
  detect,
  reconcile,
  matchesConsent,
  eligible,
  day,
} from '../src/money/consolidate.ts';
const row = {
  date: '2027-01-02',
  description: 'Loja',
  currency: 'EUR',
  minor: -1250,
};
const balance = { currency: 'EUR', type: 'CLAV', minor: 4100 };
const a = {
  scope: 'a'.repeat(32),
  rows: [row, { ...row }],
  balance,
  partial: false,
  skipped: 0,
};
const now = Date.parse('2027-01-02T13:00:00Z');
const link = {
  bank: 'Bankinter',
  count: 1,
  until: now + 90 * day,
  updated: now,
  accounts: [a],
};
const first = reconcile(link, 'user', 'proof');
test('overlap replaces complete window but preserves genuine twins and independent accounts', () => {
  const next = reconcile(
    { ...link, count: 2, accounts: [{ ...a, scope: 'b'.repeat(32) }, a] },
    'user',
    'proof',
    first,
  );
  assert.deepEqual(
    next.past.map((p) => [p.rows.length, p.points.length]),
    [
      [2, 1],
      [2, 1],
    ],
  );
  assert.throws(() =>
    reconcile({ ...link, count: 2, accounts: [a, a] }, 'user', 'proof'),
  );
});
test('new window retains older movements, replaces moved reference, prunes expired records', () => {
  const start = reconcile(
    { ...link, accounts: [{ ...a, rows: [row, { ...row, token: 'ref' }] }] },
    'user',
    'one',
  );
  const next = reconcile(
    {
      ...link,
      updated: now + 31 * day,
      accounts: [
        { ...a, rows: [{ ...row, token: 'ref', date: '2027-02-02' }] },
      ],
    },
    'user',
    'two',
    start,
  );
  assert.deepEqual(
    next.past[0].rows.map((r) => r.date),
    ['2027-02-02', '2027-01-02'],
  );
  assert.equal(next.past[0].points.length, 2);
  assert.throws(() => reconcile(link, 'user', 'one', next));
  const later = reconcile(
    { ...link, updated: now + 181 * day, accounts: [{ ...a, rows: [] }] },
    'user',
    'three',
    next,
  );
  assert.equal(later.past[0].rows.length, 1);
});
test('history requires an active matching consent, device, timestamp, count and fresh session key', () => {
  assert.ok(matchesConsent(link, first, 'user', 'proof'));
  for (const diff of [{ count: 2 }, { updated: now + 1 }, { until: now + 1 }])
    assert.ok(!matchesConsent({ ...link, ...diff }, first, 'user', 'proof'));
  assert.ok(!matchesConsent(link, first, 'other', 'proof'));
  assert.ok(!matchesConsent(link, first, 'user', 'other'));
  assert.ok(eligible(link, now));
  assert.ok(!eligible(link, now + day / 4));
  assert.ok(!eligible({ ...link, problem: 'access' }, now));
  assert.ok(!eligible({ ...link, until: now }, now));
  assert.equal(
    reconcile(
      {
        ...link,
        updated: now + 31 * day,
        until: now + day * 91,
        accounts: [{ ...a, rows: [] }],
      },
      'user',
      'proof',
      first,
    ).past[0].rows.length,
    0,
  );
});
test('only comparable observations and complete days support aggregate', () => {
  const one = {
    balance,
    points: [
      { ...balance, date: '2027-01-02' },
      { ...balance, date: '2027-01-01' },
    ],
  };
  const two = { balance, points: one.points.slice(0, 1) };
  assert.deepEqual(aggregate([one, two], 2).series, [
    { date: '2027-01-02', minor: 8200 },
  ]);
  assert.equal(
    aggregate([one, { balance: null, points: [] }], 2).complete,
    false,
  );
  assert.equal(aggregate([one], 2).subtotal, 4100);
  assert.equal(aggregate([], 1).subtotal, null);
  for (const diff of [{ currency: 'USD' }, { type: 'CLBD' }])
    assert.equal(
      aggregate([one, { ...two, balance: { ...balance, ...diff } }], 2)
        .subtotal,
      null,
    );
});
test('ambiguous matches, value dates and same-account refunds are not internal transfers', () => {
  const debit = { ...row, title: 'Transferência SEPA', account: 'A' };
  const credit = { ...row, title: 'Entrada', minor: 1250, account: 'B' };
  assert.ok(detect([debit, credit]).every((r) => r.transfer));
  for (const pair of [
    [debit, credit, credit],
    [debit, { ...credit, account: 'A' }],
    [debit, { ...credit, dateKind: 'value' }],
    [debit, { ...credit, currency: 'USD' }],
    [{ ...debit, title: 'Loja' }, credit],
  ])
    assert.ok(detect(pair).every((r) => !r.transfer));
});
test('partial response does not erase older rows outside returned page', () => {
  const partial = {
    ...link,
    updated: now + day,
    accounts: [{ ...a, partial: true, rows: [{ ...row, date: '2027-01-03' }] }],
  };
  const next = reconcile(partial, 'user', 'two', first);
  assert.equal(next.past[0].rows.length, 3);
  assert.equal(next.past[0].incomplete, true);
  assert.equal(reconcile(partial, 'user', 'two', next).past[0].rows.length, 3);
});
