import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buildCatalogue, inferName } from './article-match.ts';
import { aisle, sortShopping, planned, shoppingPlanForItem } from './workflows.ts';
test('agrega entre marcas sem perder restrições alimentares', () => {
  const article = { name: 'Arroz agulha', id: 'a', unit: 'un' };
  const match = buildCatalogue([article], []);
  assert.equal(
    match({ brand: 'Auchan', name: 'Arroz Agulha Auchan 1 kg' }).item.id,
    'a',
  );
  assert.equal(inferName({ name: 'Oat drink', brand: '' }), 'Bebida de aveia');
  assert.notEqual(
    inferName({ name: 'Leite sem lactose', brand: '' }),
    inferName({ name: 'Leite', brand: '' }),
  );
  assert.notEqual(
    inferName({ name: 'Manteiga com sal', brand: '' }),
    inferName({ name: 'Manteiga sem sal', brand: '' }),
  );
});
test('aprende associações da casa mas pede escolha quando há conflito', () => {
  const items = ['a', 'b'].map((id) => ({ id, name: id, unit: 'un' }));
  const product = { name: 'Penne rigate', brand: 'X' };
  const history = items.map((i) => ({ ...product, itemId: i.id }));
  assert.equal(
    buildCatalogue(items, history.slice(0, 1))(product).item.id,
    'a',
  );
  assert.equal(buildCatalogue(items, history)(product).ambiguous, true);
});
test('organiza a lista por secção e nome', () => {
  const items = ['Pão', 'Leite', 'Água', 'Queijo', 'Peixe congelado'].map(
    (name) => ({ name }),
  );
  assert.deepEqual(sortShopping(items).map(aisle), [
    'Bebidas',
    'Congelados',
    'Laticínios e ovos',
    'Laticínios e ovos',
    'Padaria',
  ]);
});

test('acrescenta um artigo existente sem alterar stock nem pedidos anteriores', () => {
  const item = { id: 'a', name: 'Açúcar amarelo', quantity: 2, minimum: 0, unit: 'un', location: 'Despensa' };
  const natas = planned({ id: 'n', name: 'Natas', location: 'Frigorífico' });
  const all = [item, natas];
  assert.deepEqual(shoppingPlanForItem(item, all, 'Arca'), {
    type: 'plan', name: 'Açúcar amarelo', location: 'Despensa',
  });
  assert.equal(item.quantity, 2);
  assert.equal(all.length, 2);
  assert.equal(all[1], natas);
});
test('não duplica pedidos manuais nem artigos a repor automaticamente', () => {
  const item = { id: 'a', name: 'Natas', quantity: 1, minimum: 0, unit: 'un', location: 'Frigorífico' };
  const request = planned({ id: 'n', name: ' natas ', location: 'Frigorífico' });
  assert.equal(shoppingPlanForItem(item, [item, request], 'Despensa'), null);
  assert.equal(shoppingPlanForItem({ ...item, quantity: 0 }, [], 'Despensa'), null);
  assert.deepEqual(shoppingPlanForItem({ ...item, location: '' }, [], 'Frigorífico'), {
    type: 'plan', name: 'Natas', location: 'Frigorífico',
  });
});
