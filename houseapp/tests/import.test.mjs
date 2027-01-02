import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importCopy } from '../src/import.ts';
import { initializeLocalProducts } from '../src/inventory/local-product-storage.ts';
import { initWorkflows } from '../src/inventory/local-workflows.ts';
import { locationKey } from '../src/inventory/places.ts';

test('atomic SQLite import keeps existing LAB data on invalid references, bad quantities or duplicates', (t) => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const db = {
    execSync: (q) => sql.exec(q),
    getAllSync: (q, ...v) => sql.prepare(q).all(...v),
    runSync: (q, ...v) => sql.prepare(q).run(...v),
    withTransactionSync: (fn) => {
      sql.exec('BEGIN');
      try {
        fn();
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  sql.exec(
    'CREATE TABLE items (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, quantity REAL NOT NULL, minimum REAL NOT NULL, unit TEXT NOT NULL, location TEXT NOT NULL)',
  );
  initializeLocalProducts(db);
  initWorkflows(db);
  const copy = {
    items: [
      {
        id: 'a',
        name: "Pão d'água",
        quantity: 3,
        minimum: 2,
        unit: 'un',
        location: 'A',
        archived_at: null,
      },
    ],
    products: [
      {
        barcode: '001',
        name: 'Pão',
        brand: null,
        package_label: '1',
        item_id: 'a',
        quantity: 2,
      },
      {
        barcode: '002',
        name: 'Pão',
        brand: 'Marca',
        package_label: null,
        item_id: 'a',
        quantity: 1,
      },
    ],
    requests: [{ id: 'b', name: 'Fruta', location: 'A' }],
    locations: [{ name: 'Água' }],
  };
  importCopy(db, copy, locationKey);
  assert.equal(
    sql.prepare('select sum(known_quantity) n from scanned_products').get().n,
    3,
  );
  assert.equal(
    sql.prepare('select key from saved_locations').get().key,
    'agua',
  );
  assert.equal(
    sql.prepare('select name from shopping_requests').get().name,
    'Fruta',
  );
  sql.exec('update items set quantity=4');
  for (const bad of [
    { products: [{ ...copy.products[0], item_id: 'orphan' }] },
    { items: [{ ...copy.items[0], quantity: NaN }] },
    { requests: [...copy.requests, ...copy.requests] },
  ]) {
    assert.throws(() => importCopy(db, { ...copy, ...bad }, locationKey));
    assert.equal(sql.prepare('select quantity from items').get().quantity, 4);
    assert.equal(
      sql.prepare('select count(*) n from scanned_products').get().n,
      2,
    );
  }
});
