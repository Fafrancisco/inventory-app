import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { needsShopping, parseQuantity, quantityAfterChange } from './domain.ts';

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


test('pedido manual inclui artigos acima do mínimo sem alterar stock e sem duplicar', () => {
  const item = { id: 'm', name: 'Arroz', quantity: 5, minimum: 1, unit: 'un', location: 'Despensa' };
  const manual = { ...item, manual_shopping: true };
  assert.equal(needsShopping(item), false);
  assert.equal(needsShopping(manual), true);
  assert.deepEqual(searchItems([manual], '', true), [manual]);
  assert.equal(needsShopping({ ...manual, manual_shopping: false }), false);
  assert.equal(needsShopping({ ...manual, manual_shopping: false, quantity: 1 }), true);
});
