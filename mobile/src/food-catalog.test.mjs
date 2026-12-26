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

test('aceita miniaturas do catálogo e rejeita endereços externos', async () => {
  const photo = 'https://images.openfoodfacts.org/images/products/front.jpg';
  const product = { image_front_thumb_url: photo };
  globalThis.fetch = async () => Response.json({ status: 1, product });
  assert.equal((await lookupFood('12345678')).product.photo, photo);
  product.image_front_thumb_url =
    'https://images.openfoodfacts.org.example.com/a.jpg';
  assert.equal((await lookupFood('12345678')).product.photo, undefined);
});

test('lista obtém foto sem abrir detalhe, partilha pedidos e reutiliza a ficha', async () => {
  const { listPhoto, lookupRating } = await import('./food-catalog.ts');
  const photo = 'https://images.openfoodfacts.org/images/products/list.jpg';
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({
      status: 1,
      product: { image_front_small_url: photo },
    });
  };
  const load = () => listPhoto('12340001', () => true);
  assert.deepEqual(await Promise.all([load(), load()]), [photo, photo]);
  assert.equal(
    (await lookupRating('12340001', new AbortController().signal)).photo,
    photo,
  );
  assert.equal(await listPhoto('12340002', () => false), '');
  assert.equal(calls, 1);
});

test('lista evita pedidos repetidos para embalagens sem fotografia', async () => {
  const { listPhoto } = await import('./food-catalog.ts');
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ status: 0 });
  };
  for (let i = 0; i < 2; i++)
    assert.equal(await listPhoto('12340003', () => true), '');
  assert.equal(calls, 1);
});
