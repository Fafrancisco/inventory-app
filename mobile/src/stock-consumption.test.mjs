import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { planStockConsumption as plan } from './stock-consumption.ts';

const item = { id: 'sugar', name: 'Açúcar amarelo', quantity: 1, unit: 'un', minimum: 0, location: 'Despensa' };
const product = (barcode, count) => ({ barcode, count, itemId: item.id, name: item.name, brand: barcode, size: '1 kg' });

test('consumes the only identified package atomically', () => {
  const p = product('1', 1);
  assert.deepEqual(plan(item, [p], 1), { kind: 'product', product: p });
});
test('ignores out-of-stock barcodes', () => {
  const p = product('1', 1);
  assert.deepEqual(plan(item, [p, product('2', 0)], 1), { kind: 'product', product: p });
});
test('asks which product when several brands have stock', () => {
  const products = [product('1', 1), product('2', 1)];
  assert.deepEqual(plan({ ...item, quantity: 2 }, products, 1), { kind: 'choose', products });
});
test('consumes unattributed stock first without touching packages', () => {
  assert.deepEqual(plan({ ...item, quantity: 2 }, [product('1', 1)], 1), { kind: 'generic' });
  assert.deepEqual(plan(item, [], 1), { kind: 'generic' });
});
test('non-package units and fractional unattributed stock use generic adjustment', () => {
  assert.deepEqual(plan({ ...item, unit: 'kg' }, [], 0.5), { kind: 'generic' });
  assert.deepEqual(plan({ ...item, quantity: 1.5 }, [product('1', 1)], 0.5), { kind: 'generic' });
});
test('larger adjustments can consume one product or require explicit package selection', () => {
  const p = product('1', 2);
  assert.deepEqual(plan({ ...item, quantity: 2 }, [p], 2), { kind: 'product', product: p });
  assert.deepEqual(plan({ ...item, quantity: 3 }, [p, product('2', 1)], 2), { kind: 'choose', products: [p] });
  assert.deepEqual(plan({ ...item, quantity: 2 }, [product('1', 1), product('2', 1)], 2), { kind: 'detail' });
  assert.deepEqual(plan(item, [product('1', 1)], 0.5), { kind: 'detail' });
});
test('rejects stale totals and malformed product data without selecting a mutation', () => {
  assert.deepEqual(plan(item, [product('1', 2)], 1), { kind: 'refresh' });
  assert.deepEqual(plan(item, [product('1', -1)], 1), { kind: 'refresh' });
  assert.deepEqual(plan(item, [product('1', 0.5)], 1), { kind: 'refresh' });
  assert.deepEqual(plan(item, [{ ...product('1', 1), itemId: 'other' }], 1), { kind: 'refresh' });
  assert.deepEqual(plan(item, [product('1', 0), product('1', 1)], 1), { kind: 'refresh' });
  assert.deepEqual(plan(item, [], 2), { kind: 'refresh' });
});

import { planStockAddition as add } from './stock-consumption.ts';
const empty = { ...item, quantity: 0 };
test('restocking an empty article adds the only previously identified brand', () => {
  const p = product('1', 0);
  assert.deepEqual(add(empty, [p], 1), { kind: 'product', product: p });
});
test('restocking asks which brand, including all zero-stock associations', () => {
  const products = [product('1', 0), product('2', 0)];
  assert.deepEqual(add(empty, products, 1), { kind: 'choose', products });
});
test('unidentified and already stocked articles keep existing generic addition', () => {
  assert.deepEqual(add(empty, [], 1), { kind: 'generic' });
  assert.deepEqual(add(item, [product('1', 1)], 1), { kind: 'generic' });
  assert.deepEqual(add({ ...empty, unit: 'kg' }, [], 1), { kind: 'generic' });
  assert.deepEqual(add(empty, [product('1', 0)], 0.5), { kind: 'generic' });
});
test('restocking rejects inconsistent stock snapshots or invalid amounts', () => {
  assert.deepEqual(add(empty, [product('1', 1)], 1), { kind: 'refresh' });
  assert.deepEqual(add(empty, [product('1', 0), product('1', 0)], 1), { kind: 'refresh' });
  assert.deepEqual(add(empty, [{ ...product('1', 0), itemId: 'other' }], 1), { kind: 'refresh' });
  assert.deepEqual(add(empty, [], 0), { kind: 'refresh' });
});
