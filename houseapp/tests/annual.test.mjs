import { test } from 'node:test';
import assert from 'node:assert/strict';
import { annual, activo } from '../src/money/annual.ts';
import { attach, combine, classify } from '../src/money/archive.ts';
const pdf = (lines) =>
  Buffer.from(
    '%PDF-1.6\n1 0 obj\n<<>>\nstream\n' +
      lines
        .map((s) => 'BT (' + s.replaceAll('€', '\x80') + ') Tj ET')
        .join('\n') +
      '\nendstream\nendobj',
    'latin1',
  );
test('Bankinter displaced debit and explicit credit reconcile or fail closed', () => {
  const rows = [
    'Banco: Bankinter',
    'Data Movimento',
    '01-01-2026',
    '31-12-2025',
    'Loja',
    'M4',
    '-',
    '-',
    '90,00',
    '10,00',
    '90,00',
    '02-01-2026',
    '02-01-2026',
    'Entrada',
    'TCC',
    '20,00',
    'EUR',
    '110,00',
    '-',
    '-',
  ];
  const b = annual(pdf(rows), 'Bankinter');
  assert.equal(b.opening, 10000);
  assert.equal(b.closing, 11000);
  assert.equal(b.rows[0].valueDate, '2025-12-31');
  rows[17] = '21,00';
  assert.throws(() => annual(pdf(rows), 'Bankinter'), /balance/);
});
test('Trade Republic split dates, cash only, reconcile even with currency text', () => {
  const rows = [
    'TRADE REPUBLIC',
    'Conta corrente',
    '10,00 €',
    '1,00 €',
    '3,00 €',
    '8,00 €',
    '01',
    'mar.',
    '2026',
    'Juros',
    'Interest',
    '1,00 €',
    '11,00 €',
    '02 mar.',
    '2026',
    'Transação',
    'com cartão',
    'Loja',
    'markup 0,00 €',
    '3,00 €',
    '8,00 €',
    'SÍNTESE DO BALANÇO',
    '02 mar.',
    '2026',
    'Venda',
  ];
  const r = annual(pdf(rows), 'Trade Republic');
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[1].minor, -300);
  assert.equal(classify(r.rows[0]), 'Juros');
  assert.throws(() => annual(pdf(rows), 'Bankinter'));
});
test('ActivoBank text ignores transport and available balance', () => {
  const raw =
    'ActivoBank EXTRATO DE 2026/01/01 A 2026/01/31\nSALDO INICIAL  100.00\n1.02 1.01 Loja   10.00   90.00\nTRANSPORTE  90.00\nSALDO FINAL 90.00\nSALDO DISPONIVEL 85.00';
  assert.equal(activo(raw).rows.length, 1);
  assert.throws(() => activo(raw.replace('10.00', '11.00')));
});
test('reject repeat and overlaps; preserve legitimate twins, enrich a unique match', () => {
  const r = {
    date: '2026-01-02',
    minor: -200,
    currency: 'EUR',
    description: 'Loja',
  };
  const f = {
    imports: [],
    bank: 'Trade Republic',
    updated: 0,
    feed: [{ ...r, description: '' }],
  };
  const b = attach(f, { rows: [r] });
  assert.throws(() => attach(b, { rows: [r] }), /repeat/);
  assert.throws(() => attach(b, { rows: [r, r] }), /overlap/);
  assert.equal(combine(b).matches, 1);
  assert.equal(combine(b).rows[0].description, 'Loja');
  const c = combine(attach(f, { rows: [r, r] }));
  assert.equal(c.rows.length, 2);
  assert.equal(c.ambiguous, 1);
  assert.equal(combine(f, [r], '2026-02-01').rows.length, 1);
});
