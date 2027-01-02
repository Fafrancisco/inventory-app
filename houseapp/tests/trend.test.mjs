import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trend } from '../src/money/trend.ts';
test('daily closing balances exclude future entries and net transfers', () => {
  const rows = [
    ['2027-01-03', 500],
    ['2027-01-01', -100],
    ['2027-01-01', 100],
    ['2027-01-02', -20],
    ['2026-12-27', 70],
  ].map(([date, cents]) => ({ date, cents }));
  const points = trend(650, rows, '2027-01-02', 7);
  assert.deepEqual(
    points.map((p) => p.value),
    [100, 170, 170, 170, 170, 170, 170, 150],
  );
  assert.equal(points[0].date, '2026-12-26');
});
test('six monthly buckets cross leap day and partial current month', () => {
  const dates = trend(0, [], '2024-06-02', 6).map((x) => x.date);
  assert.deepEqual(dates, [
    '2023-12-31',
    '2024-01-31',
    '2024-02-29',
    '2024-03-31',
    '2024-04-30',
    '2024-05-31',
    '2024-06-02',
  ]);
  assert.equal(trend(23, [], '2027-01-31', 30).length, 31);
});
