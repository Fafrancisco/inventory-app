import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { summarizeStock } from './product-model.ts';
const row = (articleId, barcode, amount, unit, packages = 1) => ({
  articleId,
  product: {
    barcode,
    name: 'Arroz',
    packageSize: amount === null ? undefined : { amount, unit },
  },
  packages,
});
test('agrupa produtos associados e soma formatos compatíveis', () => {
  const result = summarizeStock('agulha', [
    row('agulha', '1', 1, 'kg'),
    row('agulha', '2', 500, 'g'),
    row('basmati', '3', 1, 'kg'),
  ]);
  assert.deepEqual(result, {
    articleId: 'agulha',
    packages: 2,
    weightGrams: 1500,
    volumeMl: null,
    unknownSizePackages: 0,
  });
});
test('mantém dimensões diferentes e formatos desconhecidos separados', () => {
  const result = summarizeStock('a', [
    row('a', '1', 1, 'l'),
    row('a', '2', 500, 'g'),
    row('a', '3', null, null, 2),
  ]);
  assert.equal(result.volumeMl, 1000);
  assert.equal(result.weightGrams, 500);
  assert.equal(result.unknownSizePackages, 2);
});
test('recusa quantidades inválidas', () => {
  assert.throws(() => summarizeStock('a', [row('a', '1', 1, 'kg', -1)]));
  assert.throws(() => summarizeStock('a', [row('a', '1', 0, 'kg')]));
});
