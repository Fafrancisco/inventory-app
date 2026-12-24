import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { apiOrigin } from './api-url.ts';
test('aceita apenas origens HTTPS sem caminhos nem credenciais', () => {
  assert.equal(apiOrigin('https://api.example.com'), 'https://api.example.com');
  for (const value of [
    undefined,
    'http://api.example.com',
    'https://user:pass@api.example.com',
    'https://api.example.com/path',
    'https://api.example.com/?x=1',
  ])
    assert.throws(() => apiOrigin(value));
});
