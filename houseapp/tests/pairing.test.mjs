import { test } from 'node:test';
import assert from 'node:assert/strict';
import { match, payload, short, activeTicket } from '../src/money/pairing.ts';
import { toQR } from 'toqr';
test('QR resolves one active request, never contains device or factor', () => {
  const r = { ticket: 'a'.repeat(32), id: 'b'.repeat(64), until: 600000 };
  const qr = payload(r);
  assert.equal(qr, 'LAB224.' + r.ticket);
  assert.equal(short(r), 'AAAAAAAA');
  assert.ok(Number.isInteger(Math.sqrt(toQR(qr).length)));
  assert.deepEqual(match(qr, [r], 1), { ok: true, value: r });
  for (const data of ['https://example.org/', qr + ' ', r.id, qr.slice(0, -1)])
    assert.equal(match(data, [r], 1).ok, false);
  assert.equal(match(qr, [r, r], 1).ok, false);
  assert.equal(match(qr, [r], 600000).ok, false);
  assert.equal(activeTicket({ ...r, ticket: '123' }, 1), false);
  assert.equal(activeTicket({ ...r, until: 990000 }, 1), false);
});
