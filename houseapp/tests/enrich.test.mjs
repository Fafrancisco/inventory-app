import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8, zlibSync } from 'fflate';
import {
  lineTitle,
  identifiers,
  statement,
  match,
  merge,
} from '../src/money/enrich.ts';
const row = {
  date: '2027-01-01',
  minor: -123,
  currency: 'EUR',
  description: 'Sem descrição do banco',
};
const a = { rows: [row], partial: false, skipped: 0 };
const csv = 'Data;Descrição;Valor\n01/01/2027;Livraria;-1,23';
const { rows } = statement(csv);
test('import only updates annotations and repeating it is a no-op', () => {
  const orig = JSON.stringify(a),
    r = match(a, rows, {});
  assert.equal(lineTitle(row), 'Saída');
  assert.equal(lineTitle({ ...row, minor: 9 }), 'Entrada');
  assert.equal(r.changes.length, 1);
  const id = r.changes[0].id;
  const next = merge(
    { [id]: { text: '', category: 'Lazer', source: 'manual' } },
    r.changes,
  );
  assert.equal(next[id].category, 'Lazer');
  assert.equal(next[id].text, 'Livraria');
  assert.equal(match(a, rows, next).existing, 1);
  assert.deepEqual(merge(next, r.changes), next);
  assert.equal(JSON.stringify(a), orig);
  assert.equal(match(a, rows, { [id]: { text: 'Minha nota' } }).existing, 1);
});
test('ambiguity on either side, date, direction, currency and partial pages fail closed', () => {
  assert.equal(match(a, [...rows, ...rows], {}).changes.length, 0);
  assert.equal(match({ ...a, rows: [row, row] }, rows, {}).changes.length, 0);
  for (const change of [
    { minor: 123 },
    { currency: 'USD' },
    { date: '2027-01-02' },
    { dateKind: 'value' },
    { description: 'Banco' },
  ])
    assert.equal(
      match({ ...a, rows: [{ ...row, ...change }] }, rows, {}).changes.length,
      0,
    );
  for (const change of [{ partial: true }, { skipped: 1 }])
    assert.equal(match({ ...a, ...change }, rows, {}).changes.length, 0);
  const tokens = ['a', 'b'].map((c) => ({ ...row, token: c.repeat(32) }));
  assert.equal(new Set(identifiers({ rows: tokens })).size, 2);
  assert.equal(match({ rows: tokens }, rows, {}).changes.length, 0);
});
test('Trade Republic cash statement columns and Excel sheet', () => {
  for (const header of [
    'Date;Type;Description;Money in;Money out;Balance',
    'Data;Tipo;Descrição;Entrada de dinheiro;Saída de dinheiro;Saldo',
  ]) {
    const r = statement(
      header +
        '\n01/01/2027;Cartão;Loja;;1,23;99,00\n01/01/2027;Juros;Juro;1,02;;100,02',
    );
    assert.deepEqual(
      r.rows.map((x) => x.cents),
      [-123, 102],
    );
  }
  const xml =
    '<worksheet><sheetData>' +
    csv
      .split('\n')
      .map(
        (l) =>
          '<row>' +
          l
            .split(';')
            .map(
              (x, i) =>
                '<c r="' +
                'ABC'[i] +
                '1" t="inlineStr"><is><t>' +
                x +
                '</t></is></c>',
            )
            .join('') +
          '</row>',
      )
      .join('') +
    '</sheetData></worksheet>';
  assert.equal(
    statement(zipSync({ 'xl/worksheets/sheet1.xml': strToU8(xml) })).rows[0]
      .label,
    'Livraria',
  );
});
function pdf(...streams) {
  return Buffer.concat([
    Buffer.from('%PDF-1.6\n'),
    ...streams.flatMap((s, i) => [
      Buffer.from(i + 1 + ' 0 obj\n<< /Filter /FlateDecode >>\nstream\n'),
      zlibSync(Buffer.from(s, 'latin1')),
      Buffer.from('\nendstream\nendobj\n'),
    ]),
  ]);
}
test('compressed PDF cells, Portuguese dates, running balance and explicit sign', () => {
  const p = pdf(
    'BT (31 dez. 2026) Tj ET BT (Cartao Padaria) Tj ET BT (2,00 EUR) Tj ET BT (93,10 EUR) Tj ET BT (01 jan. 2027 Livraria 1,23 EUR 91,87 EUR) Tj ET BT (02/01/2027 Juro +2,10 EUR) Tj ET',
  );
  const r = statement(p);
  assert.equal(r.skipped, 1);
  assert.deepEqual(
    r.rows.map((x) => x.cents),
    [-123, 210],
  );
  assert.equal(match(a, r.rows, {}).changes[0].text, 'Livraria');
});
test('PDF text with Unicode map and hex glyphs', () => {
  const hex = Buffer.from('01/01/2027 Loja -1,23 EUR').toString('hex');
  const p = pdf(
    'begincmap 1 beginbfrange <20> <7e> <0020> endbfrange endcmap',
    'BT /F1 9 Tf [<' + hex + '>] TJ ET',
  );
  assert.equal(statement(p).rows[0].cents, -123);
});
test('reject invalid, encrypted, oversized, foreign currency and unsigned ambiguous PDF', () => {
  for (const v of [
    '%',
    'x'.repeat(2000001),
    Buffer.from('%PDF-1.5 /Encrypt'),
    pdf('BT (01/01/2027 Loja 2,10 20,00) Tj ET'),
    csv.replace('Valor', 'Valor;Moeda').replace('1,23', '1,23;GBP'),
  ])
    assert.throws(() => statement(v));
});
