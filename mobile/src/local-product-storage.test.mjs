import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  initializeLocalProducts,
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

import { initWorkflows, localAction } from './local-workflows.ts';
test('compra manual é atómica e não duplica o stock', () => {
  const { db } = setup();
  initWorkflows(db);
  initWorkflows(db);
  localAction(db, { type: 'plan', name: 'Pão', location: 'Despensa' }, 'plan');
  assert.equal(db.getAllSync('select * from items').length, 0);
  const buy = { type: 'buy', id: 'plan', quantity: 3 };
  assert.throws(() => localAction(db, { ...buy, target: 'inexistente' }, 'x'));
  localAction(db, buy, 'bread');
  assert.throws(() => localAction(db, buy, 'bread2'));
  assert.equal(db.getFirstSync('select sum(quantity) q from items').q, 3);
});
test('mover embalagens preserva totais e arquivo exige a mesma versão', () => {
  const { db } = setup();
  initWorkflows(db);
  addLocalProduct(db, product('111'), item);
  addLocalProduct(db, product('222', 'other'), { ...item, id: 'other' });
  localAction(
    db,
    { type: 'relink', id: 'rice', target: 'other', barcode: '111' },
    '',
  );
  assert.equal(
    db.getFirstSync("select quantity from items where id='other'").quantity,
    2,
  );
  assert.equal(listLocalProducts(db, 'other').length, 2);
  const purge = { type: 'purge', id: 'other', stamp: 'now' };
  assert.throws(() => localAction(db, purge, ''));
  assert.equal(listLocalProducts(db, 'other').length, 2);
  db.execSync("update items set archived_at='now' where id='other'");
  localAction(db, { ...purge, type: 'restore' }, '');
  assert.equal(listLocalProducts(db, 'other').length, 2);
  db.execSync("update items set archived_at='now' where id='other'");
  localAction(db, purge, '');
  assert.equal(listLocalProducts(db, 'other').length, 0);
});

test('locais guardados sobrevivem à inicialização sem criar artigos', () => {
  const { db } = setup();
  initWorkflows(db);
  db.runSync("insert into saved_locations values ('arca 2','Arca 2')");
  initWorkflows(db);
  assert.equal(
    db.getFirstSync('select name from saved_locations').name,
    'Arca 2',
  );
  assert.throws(() =>
    db.runSync("insert into saved_locations values ('arca 2','ARCA 2')"),
  );
  assert.equal(db.getFirstSync('select count(*) n from items').n, 0);
});

import { planStockConsumption } from './stock-consumption.ts';
test('quick decrement consumes the only scanned package and keeps both stocks consistent', () => {
  const { db, sql } = setup();
  addLocalProduct(db, product('111'), item);
  const current = { ...item, quantity: 1 };
  assert.throws(() => adjustItem(db, current.id, -1), /Escolhe o produto/);
  const decision = planStockConsumption(current, listLocalProducts(db, current.id), 1);
  assert.equal(decision.kind, 'product');
  changeProductStock(db, current.id, decision.product.barcode, -1);
  assert.equal(db.getFirstSync('SELECT quantity FROM items WHERE id=?', current.id).quantity, 0);
  assert.equal(listLocalProducts(db, current.id)[0].count, 0);
  sql.close();
});

import { planStockAddition } from './stock-consumption.ts';
test('restock selects a zero-stock barcode then increases the article and package totals together', () => {
  const { db, sql } = setup();
  addLocalProduct(db, product('111'), item);
  addLocalProduct(db, product('222'), null);
  changeProductStock(db, item.id, '111', -1);
  changeProductStock(db, item.id, '222', -1);
  const choice = planStockAddition(item, listLocalProducts(db, item.id), 1);
  assert.equal(choice.kind, 'choose');
  assert.equal(choice.products.length, 2);
  changeProductStock(db, item.id, choice.products[1].barcode, 1);
  assert.equal(db.getFirstSync('SELECT quantity FROM items WHERE id=?', item.id).quantity, 1);
  assert.deepEqual(listLocalProducts(db, item.id).map((p) => p.count), [0, 1]);
  sql.close();
});
