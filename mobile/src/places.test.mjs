import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { cleanPlace, locationKey, places } from './places.ts';

test('um local vazio aparece nos filtros e nos seletores de artigos', () => {
  const saved = ['Armário da cozinha'];
  assert.deepEqual(places([], false, saved), saved);
  assert.equal(places([], true, saved)[0], saved[0]);
  assert.deepEqual(
    places([{ location: '  ARMARIO da cozinha ' }], false, saved),
    saved,
  );
});

test('os locais predefinidos não se repetem e o filtro sem local continua disponível', () => {
  assert.equal(cleanPlace('  Arca   2  '), 'Arca 2');
  assert.equal(locationKey('Frigorífico'), locationKey('FRIGORIFICO'));
  const items = [{ location: '' }, { location: 'Frigorífico' }];
  assert.deepEqual(places(items, false, ['Frigorífico']), ['Frigorífico', '']);
  const options = places(items, true, ['Frigorífico']);
  assert.equal(options.includes(''), false);
  assert.equal(options.filter((n) => n === 'Frigorífico').length, 1);
});
