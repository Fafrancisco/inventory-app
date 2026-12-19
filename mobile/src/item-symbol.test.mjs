import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { itemSymbol } from './item-symbol.ts';

test('o símbolo depende do artigo e ignora marca, acentos e formato', () => {
  assert.deepEqual(
    itemSymbol('Continente • ARROZ agulha 1 kg'),
    itemSymbol('Arroz agulha Golden Sun'),
  );
  assert.equal(itemSymbol('Arroz basmati')[0], 'rice');
  assert.equal(itemSymbol('Leite meio-gordo')[0], 'milk-carton');
  assert.equal(itemSymbol('PÃES')[0], 'bread-slice');
  assert.equal(itemSymbol('Maçãs')[0], 'food-apple');
});
test('o primeiro alimento reconhecido prevalece e não há correspondências parciais', () => {
  assert.equal(itemSymbol('Leite de arroz')[0], 'milk-carton');
  assert.equal(itemSymbol('Arroz de leite')[0], 'rice');
  for (const name of ['Chávena', 'MassaDois', '', 'Produto novo'])
    assert.equal(itemSymbol(name)[0], 'package-variant-closed');
});
