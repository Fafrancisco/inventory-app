import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  DEFAULT_MINIMUM,
  photoBarcodes,
  needsShopping,
  parseQuantity,
  quantityAfterChange,
  shoppingSuggestions,
} from './domain.ts';

test('compras inclui o mínimo e exclui quantidades acima', () => {
  const item = {
    id: '1',
    name: 'Arroz',
    quantity: 1,
    minimum: 1,
    unit: 'kg',
    location: 'Despensa',
  };
  assert.equal(needsShopping(item), true);
  assert.equal(needsShopping({ ...item, quantity: 1.001 }), false);
});
test('quantidades não são negativas e respeitam três casas decimais', () => {
  assert.equal(quantityAfterChange(0.5, -1), 0);
  assert.equal(quantityAfterChange(0.1, 0.2), 0.3);
});
test('valida entrada decimal portuguesa e rejeita valores inválidos', () => {
  assert.equal(parseQuantity('1,250'), 1.25);
  for (const invalid of ['', '-1', '1.2345', '12abc', 'Infinity'])
    assert.equal(parseQuantity(invalid), null);
});

import { searchItems } from './domain.ts';
test('pesquisa cruza local e artigo, ignora acentos e respeita a lista de compras', () => {
  const milk = {
    id: 'a',
    name: 'Leite',
    location: 'Frigorífico',
    quantity: 1,
    minimum: 1,
    unit: 'L',
  };
  const items = [milk, { ...milk, id: 'b', quantity: 2 }];
  assert.deepEqual(searchItems(items, ' FRIGO  leite ', true), [milk]);
  assert.deepEqual(searchItems(items, 'frigorifico', false), items);
  assert.deepEqual(searchItems(items, '', true), [milk]);
  assert.deepEqual(searchItems(items, 'arroz', false), []);
});

test('fotografia dá prioridade à marca com mais stock e ignora marcas esgotadas', () => {
  const products = [
    { barcode: '01234567', quantity: 0 },
    { barcode: '12345678', quantity: 1 },
    { barcode: '23456789', quantity: 3 },
  ];
  assert.deepEqual(photoBarcodes(products), ['23456789', '12345678']);
  products[2].quantity = 0;
  assert.deepEqual(photoBarcodes(products), ['12345678']);
});

test('compras preserva uma ordem estável para embalagens sem stock', () => {
  assert.deepEqual(
    photoBarcodes([
      { barcode: '12345678', quantity: 0 },
      { barcode: '01234567', quantity: 0 },
    ]),
    ['01234567', '12345678'],
  );
  assert.deepEqual(photoBarcodes([]), []);
});

test('por defeito só entra nas compras quando o stock chega a zero', () => {
  assert.equal(DEFAULT_MINIMUM, 0);
  assert.equal(needsShopping({ quantity: 1, minimum: DEFAULT_MINIMUM }), false);
  assert.equal(
    needsShopping({ quantity: 0.001, minimum: DEFAULT_MINIMUM }),
    false,
  );
  assert.equal(needsShopping({ quantity: 0, minimum: DEFAULT_MINIMUM }), true);
});

test('sugestões de compras pesquisam todos os artigos ativos, com ou sem stock', () => {
  const base = { quantity: 3, minimum: 0, unit: 'un', location: 'Despensa' };
  const items = [
    { ...base, id: '1', name: 'Açúcar amarelo' },
    { ...base, id: '2', name: 'Açúcar branco', quantity: 0 },
    { ...base, id: '3', name: 'Iogurte', location: 'Frigorífico' },
    { ...base, id: '4', name: 'Açúcar em pó', archived_at: '2027-01-01' },
    { ...base, id: '5', name: 'Açúcar mascavado', planned: true },
  ];
  assert.deepEqual(shoppingSuggestions(items, '').map(i => i.id), ['1', '2', '3']);
  assert.deepEqual(shoppingSuggestions(items, 'ACUC').map(i => i.id), ['1', '2']);
  assert.deepEqual(shoppingSuggestions(items, 'acucar ama').map(i => i.id), ['1']);
  assert.deepEqual(shoppingSuggestions(items, 'frigorifico').map(i => i.id), ['3']);
  assert.deepEqual(shoppingSuggestions(items, 'acucar mascavado'), []);
  assert.equal(items[0].quantity, 3);
});
