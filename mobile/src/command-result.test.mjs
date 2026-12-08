import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { isDefinitiveFirstRejection } from './command-result.ts';
test('clear only a first-attempt business rejection', () => {
  assert.equal(isDefinitiveFirstRejection(false, 'P0001'), true);
  assert.equal(isDefinitiveFirstRejection(true, 'P0001'), false);
  assert.equal(isDefinitiveFirstRejection(false, undefined), false);
  assert.equal(isDefinitiveFirstRejection(false, '503'), false);
});
