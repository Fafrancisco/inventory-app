import * as SQLite from 'expo-sqlite';
import type { Item } from './domain';
import type { ProductStock } from './product-stock';
import {
  initializeLocalProducts,
  listLocalProducts,
  assertItemStock,
  adjustItem,
  changeProductStock,
  addLocalProduct,
  initializeLocalShopping,
  setShopping,
} from './local-product-storage';

const database = SQLite.openDatabaseSync('inventory-local.db');
export function initialize() {
  database.execSync(
    `CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, quantity REAL NOT NULL, minimum REAL NOT NULL, unit TEXT NOT NULL, location TEXT NOT NULL);`,
  );
  initializeLocalShopping(database);
}
export function loadItems(): Item[] {
  return database.getAllSync<Omit<Item, 'manual_shopping'> & { manual_shopping: number }>(
    'SELECT id, name, quantity, minimum, unit, location, manual_shopping FROM items ORDER BY name COLLATE NOCASE',
  ).map(item => ({ ...item, manual_shopping: !!item.manual_shopping }));
}
export function saveItem(item: Item) {
  assertItemStock(database, item);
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
export function setLocalShopping(id: string, selected: boolean, purchase = 0) {
  setShopping(database, id, selected, purchase);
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
  archived?: boolean;
  articleName?: string;
};
export function initializeScannedProducts() {
  initializeLocalProducts(database);
}
export function listProductsWithStock(itemId: string): ProductStock[] {
  return listLocalProducts(database, itemId);
}
export function adjustProductStock(
  itemId: string,
  barcode: string,
  delta: number,
) {
  changeProductStock(database, itemId, barcode, delta);
}
export function adjustLocalItem(item: Item, delta: number) {
  adjustItem(database, item.id, delta);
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
  addLocalProduct(database, product, newItem);
}

