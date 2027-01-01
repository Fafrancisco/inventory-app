import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  captureInventorySwipe,
  completeInventorySwipe,
  inventorySwipeOffset,
} from './inventory-swipe.ts';

const both = { shopping: true, archive: true };
const move = (dx, dy = 0, numberActiveTouches = 1) => ({ dx, dy, numberActiveTouches });

test('gesto à direita acrescenta compras; esquerda arquiva', () => {
  assert.equal(captureInventorySwipe(move(30), both), 'shopping');
  assert.equal(captureInventorySwipe(move(-30), both), 'archive');
  assert.equal(completeInventorySwipe('shopping', move(110), false), 'shopping');
  assert.equal(completeInventorySwipe('archive', move(-110), false), 'archive');
});

test('toques, deslocamento vertical, diagonal e múltiplos dedos não capturam', () => {
  for (const gesture of [move(2), move(18), move(20, 70), move(45, 28), move(70, 0, 2)])
    assert.equal(captureInventorySwipe(gesture, both), null);
  assert.equal(captureInventorySwipe(move(40), { shopping: false, archive: true }), null);
  assert.equal(captureInventorySwipe(move(-40), { shopping: true, archive: false }), null);
});

test('gestos curtos, cancelados ou invertidos não alteram compras nem arquivo', () => {
  for (const direction of ['shopping', 'archive']) {
    const sign = direction === 'shopping' ? 1 : -1;
    assert.equal(completeInventorySwipe(direction, move(sign * 95), false), null);
    assert.equal(completeInventorySwipe(direction, move(sign * 120, 80), false), null);
    assert.equal(completeInventorySwipe(direction, move(sign * 120), true), null);
    assert.equal(completeInventorySwipe(direction, move(-sign * 120), false), null);
  }
  assert.equal(completeInventorySwipe(null, move(120), false), null);
});

test('a linha fica limitada à direção inicial', () => {
  assert.equal(inventorySwipeOffset('shopping', 300), 168);
  assert.equal(inventorySwipeOffset('shopping', -300), 0);
  assert.equal(inventorySwipeOffset('archive', -300), -144);
  assert.equal(inventorySwipeOffset('archive', 300), 0);
});
