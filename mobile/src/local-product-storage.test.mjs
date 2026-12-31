import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  initializeLocalProducts,
  initializeLocalShopping,
  setShopping,
  listLocalProducts,
  addLocalProduct,
  adjustItem,
  changeProductStock,
  assertItemStock,
} from './local-product-storage.ts';

function setup(legacy = false) {
  const sql = new DatabaseSync(':memory:');
  const db = {
    execSync: (statement) => sql.exec(statement),
    runSync: (statement, ...args) => sql.prepare(statement).run(...args),
    getFirstSync: (statement, ...args) =>
      sql.prepare(statement).get(...args) ?? null,
    getAllSync: (statement, ...args) => sql.prepare(statement).all(...args),
    withTransactionSync: (action) => {
      sql.exec('BEGIN');
      try {
        action();
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  db.execSync(
    'CREATE TABLE items (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, quantity REAL NOT NULL, minimum REAL NOT NULL, unit TEXT NOT NULL, location TEXT NOT NULL)',
  );
  if (legacy)
    db.execSync(
      'CREATE TABLE scanned_products (barcode TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL, size TEXT NOT NULL, item_id TEXT NOT NULL REFERENCES items(id))',
    );
  initializeLocalProducts(db);
  initializeLocalProducts(db);
  return { sql, db };
}
const item = {
  id: 'rice',
  name: 'Arroz',
  quantity: 0,
  minimum: 1,
  unit: 'un',
  location: '',
};
const product = (barcode, id = 'rice') => ({
  barcode,
  name: 'Arroz',
  brand: barcode,
  size: '1 kg',
  itemId: id,
});
test('duas marcas são somadas e operações por produto mantêm o total', () => {
  const { db, sql } = setup();
  addLocalProduct(db, product('111'), item);
  addLocalProduct(db, product('222'), null);
  addLocalProduct(db, product('222'), null);
  assert.deepEqual(
    listLocalProducts(db, 'rice').map((p) => p.count),
    [1, 2],
  );
  assert.equal(
    db.getFirstSync('SELECT quantity FROM items WHERE id=?', 'rice').quantity,
    3,
  );
  changeProductStock(db, 'rice', '222', -1);
  assert.deepEqual(
    listLocalProducts(db, 'rice').map((p) => p.count),
    [1, 1],
  );
  assert.equal(
    db.getFirstSync('SELECT quantity FROM items WHERE id=?', 'rice').quantity,
    2,
  );
  assert.throws(() => changeProductStock(db, 'rice', '222', -2), /suficientes/);
  assert.equal(
    db.getFirstSync('SELECT quantity FROM items WHERE id=?', 'rice').quantity,
    2,
  );
  assert.throws(
    () => changeProductStock(db, 'other', '111', -1),
    /indisponível/,
  );
  sql.close();
});
test('ajustes genéricos só consomem quantidades não identificadas', () => {
  const { db, sql } = setup();
  addLocalProduct(db, product('111'), item);
  adjustItem(db, 'rice', 2);
  adjustItem(db, 'rice', -2);
  assert.throws(() => adjustItem(db, 'rice', -1), /Escolhe o produto/);
  assert.throws(
    () => assertItemStock(db, { ...item, quantity: 1, unit: 'kg' }),
    /unidade/,
  );
  assert.equal(
    db.getFirstSync('SELECT quantity FROM items WHERE id=?', 'rice').quantity,
    1,
  );
  changeProductStock(db, 'rice', '111', -1);
  adjustItem(db, 'rice', -1);
  assert.equal(
    db.getFirstSync('SELECT quantity FROM items WHERE id=?', 'rice').quantity,
    0,
  );
  sql.close();
});
test('associações antigas permanecem sem stock identificado e tentativas inválidas revertem', () => {
  const { db, sql } = setup(true);
  db.runSync(
    'INSERT INTO items VALUES (?,?,?,?,?,?)',
    ...['rice', 'Arroz', 5, 1, 'un', ''],
  );
  db.runSync(
    'INSERT INTO scanned_products (barcode,name,brand,size,item_id) VALUES (?,?,?,?,?)',
    '111',
    'Arroz',
    'A',
    '1 kg',
    'rice',
  );
  assert.equal(listLocalProducts(db, 'rice')[0].count, 0);
  addLocalProduct(db, product('111'), null);
  assert.equal(listLocalProducts(db, 'rice')[0].count, 1);
  assert.equal(
    db.getFirstSync('SELECT quantity FROM items WHERE id=?', 'rice').quantity,
    6,
  );
  assert.throws(
    () =>
      addLocalProduct(db, product('111', 'other'), { ...item, id: 'other' }),
    /outro artigo/,
  );
  assert.equal(db.getFirstSync('SELECT COUNT(*) AS n FROM items').n, 1);
  sql.close();
});


test('pedido manual local é persistido, removível e concluído com a compra', () => {
  const { db, sql } = setup();
  addLocalProduct(db, product('111'), item);
  addLocalProduct(db, product('111'), null);
  initializeLocalShopping(db);
  initializeLocalShopping(db);
  const state = () => ({ ...db.getFirstSync('SELECT quantity,manual_shopping FROM items WHERE id=?', 'rice') });
  assert.deepEqual(state(), { quantity: 2, manual_shopping: 0 });
  setShopping(db, 'rice', true);
  setShopping(db, 'rice', true);
  assert.deepEqual(state(), { quantity: 2, manual_shopping: 1 });
  setShopping(db, 'rice', false);
  assert.deepEqual(state(), { quantity: 2, manual_shopping: 0 });
  setShopping(db, 'rice', true);
  assert.throws(() => setShopping(db, 'rice', false, 999999999));
  assert.deepEqual(state(), { quantity: 2, manual_shopping: 1 });
  setShopping(db, 'rice', false, 3);
  assert.deepEqual(state(), { quantity: 5, manual_shopping: 0 });
  assert.equal(listLocalProducts(db, 'rice')[0].count, 2);
  sql.close();
});
