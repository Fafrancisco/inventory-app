import * as SQLite from 'expo-sqlite';
import type { Item } from './domain';

const database = SQLite.openDatabaseSync('inventory-local.db');
export function initialize() {
  database.execSync(
    `CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, quantity REAL NOT NULL, minimum REAL NOT NULL, unit TEXT NOT NULL, location TEXT NOT NULL);`,
  );
}
export function loadItems(): Item[] {
  return database.getAllSync<Item>(
    'SELECT id, name, quantity, minimum, unit, location FROM items ORDER BY name COLLATE NOCASE',
  );
}
export function saveItem(item: Item) {
  database.runSync(
    'INSERT INTO items (id,name,quantity,minimum,unit,location) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,quantity=excluded.quantity,minimum=excluded.minimum,unit=excluded.unit,location=excluded.location',
    item.id,
    item.name,
    item.quantity,
    item.minimum,
    item.unit,
    item.location,
  );
}
export function deleteItem(id: string) {
  database.runSync('DELETE FROM items WHERE id = ?', id);
}

export type ScannedProduct = {
  barcode: string;
  name: string;
  brand: string;
  size: string;
  itemId: string;
};
export function initializeScannedProducts() {
  database.execSync(
    `PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS scanned_products (barcode TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, brand TEXT NOT NULL, size TEXT NOT NULL, item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE);`,
  );
}
export function findScannedProduct(barcode: string): ScannedProduct | null {
  return database.getFirstSync<ScannedProduct>(
    'SELECT barcode,name,brand,size,item_id as itemId FROM scanned_products WHERE barcode=?',
    barcode,
  );
}
export function productsForItem(itemId: string): ScannedProduct[] {
  return database.getAllSync<ScannedProduct>(
    'SELECT barcode,name,brand,size,item_id as itemId FROM scanned_products WHERE item_id=? ORDER BY name',
    itemId,
  );
}
export function addScannedProduct(
  product: ScannedProduct,
  newItem: Item | null,
) {
  database.withTransactionSync(() => {
    const existing = findScannedProduct(product.barcode);
    if (existing && existing.itemId !== product.itemId)
      throw new Error('Este produto já está associado a outro artigo.');
    if (newItem) saveItem(newItem);
    const item = database.getFirstSync<Item>(
      'SELECT * FROM items WHERE id=?',
      product.itemId,
    );
    if (!item || item.unit !== 'un' || item.quantity >= 999999999)
      throw new Error('Escolhe um artigo contabilizado em unidades.');
    database.runSync(
      'INSERT INTO scanned_products (barcode,name,brand,size,item_id) VALUES (?,?,?,?,?) ON CONFLICT(barcode) DO UPDATE SET name=excluded.name,brand=excluded.brand,size=excluded.size',
      product.barcode,
      product.name,
      product.brand,
      product.size,
      product.itemId,
    );
    database.runSync(
      'UPDATE items SET quantity=quantity+1 WHERE id=?',
      product.itemId,
    );
  });
}
