import { strict as assert } from 'node:assert';
import { test, afterEach } from 'node:test';
import { lookupFood } from './food-catalog.ts';
const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
test('preserva zeros e suporta dados incompletos', async () => {
  let requested = '';
  globalThis.fetch = async (url) => {
    requested = url;
    return new Response(
      JSON.stringify({
        status: 1,
        product: { product_name: ' Arroz ', brands: null },
      }),
      { status: 200 },
    );
  };
  assert.deepEqual(await lookupFood('0012345678905'), {
    status: 'found',
    product: {
      barcode: '0012345678905',
      name: 'Arroz',
      brand: '',
      quantity: '',
    },
  });
  assert.match(requested, /0012345678905/);
});
test('distingue produto desconhecido de erro de rede e de código inválido', async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ status: 0 }), { status: 200 });
  assert.equal((await lookupFood('12345678')).status, 'not-found');
  globalThis.fetch = async () => new Response('', { status: 503 });
  await assert.rejects(lookupFood('12345678'));
  await assert.rejects(lookupFood('../bad'));
});
