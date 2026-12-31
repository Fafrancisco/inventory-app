import * as SQLite from 'expo-sqlite';
import { photoBarcodes, type Item } from './domain';
import type { ProductStock } from './product-stock';
import {
  initializeLocalProducts,
  listLocalProducts,
  assertItemStock,
  adjustItem,
  changeProductStock,
  addLocalProduct,
} from './local-product-storage';

import { locationKey } from './places';
import { initWorkflows, localAction } from './local-workflows';
import { planned, type Action } from './workflows';
export function workflow(a: Action) {
  localAction(database, a, String(Date.now()) + '-' + Math.random());
}
export function saveLocation(name: string) {
  database.runSync(
    'insert into saved_locations(key,name) values(?,?)',
    locationKey(name),
    name,
  );
}
export function localLocations() {
  return database
    .getAllSync<{ name: string }>(
      'select name from saved_locations order by name',
    )
    .map((r) => r.name);
}
const database = SQLite.openDatabaseSync('inventory-local.db');
export function initialize() {
  database.execSync(
    `CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, quantity REAL NOT NULL, minimum REAL NOT NULL, unit TEXT NOT NULL, location TEXT NOT NULL);`,
  );
}
export function loadItems(): Item[] {
  const groups = new Map<string, { barcode: string; quantity: number }[]>();
  for (const product of database.getAllSync<{
    item_id: string;
    barcode: string;
    quantity: number;
  }>(
    'SELECT item_id,barcode,known_quantity AS quantity FROM scanned_products',
  )) {
    const group = groups.get(product.item_id) ?? [];
    group.push(product);
    groups.set(product.item_id, group);
  }
  return database
    .getAllSync<Item>(
      'SELECT id, name, quantity, minimum, unit, location, archived_at FROM items ORDER BY name COLLATE NOCASE',
    )
    .map<Item>((item) => ({
      ...item,
      barcodes: photoBarcodes(groups.get(item.id) ?? []),
    }))
    .concat(
      database.getAllSync<Item>('select * from shopping_requests').map(planned),
    );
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
export function archiveItem(id: string) {
  database.runSync(
    'update items set archived_at=? where id=? and archived_at is null',
    new Date().toISOString(),
    id,
  );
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
  initWorkflows(database);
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
    'SELECT barcode,p.name,brand,size,item_id as itemId,i.archived_at is not null as archived,i.name as articleName FROM scanned_products p join items i on p.item_id=i.id WHERE barcode=?',
    barcode,
  );
}
export function localAssociations() {
  return database.getAllAsync<import('./article-match').Association>(
    'SELECT name, brand, item_id AS itemId FROM scanned_products',
  );
}
export function productsForItem(itemId: string): ScannedProduct[] {
  return database.getAllSync<ScannedProduct>(
    'SELECT barcode,name,brand,size,item_id as itemId FROM scanned_products WHERE item_id=? ORDER BY name',
    itemId,
  );
}
export function restoreScan(product: ScannedProduct) {
  database.withTransactionSync(() => {
    const result = database.runSync(
      "update items set archived_at=null,quantity=quantity+1 where id=? and archived_at is not null and unit='un' and quantity+1<=999999999.999",
      product.itemId,
    );
    if (
      !result.changes ||
      !database.runSync(
        'update scanned_products set known_quantity=known_quantity+1 where barcode=? and item_id=?',
        product.barcode,
        product.itemId,
      ).changes
    )
      throw Error();
  });
}
export function addScannedProduct(
  product: ScannedProduct,
  newItem: Item | null,
) {
  addLocalProduct(database, product, newItem);
}
