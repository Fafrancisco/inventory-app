import * as SQLite from 'expo-sqlite';
import type { Item } from './domain';

const database = SQLite.openDatabaseSync('inventory-local.db');
export function initialize() {
  database.execSync(`CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, quantity REAL NOT NULL, minimum REAL NOT NULL, unit TEXT NOT NULL, location TEXT NOT NULL);`);
}
export function loadItems(): Item[] {
  return database.getAllSync<Item>('SELECT id, name, quantity, minimum, unit, location FROM items ORDER BY name COLLATE NOCASE');
}
export function saveItem(item: Item) {
  database.runSync('INSERT INTO items (id,name,quantity,minimum,unit,location) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,quantity=excluded.quantity,minimum=excluded.minimum,unit=excluded.unit,location=excluded.location', item.id, item.name, item.quantity, item.minimum, item.unit, item.location);
}
export function deleteItem(id: string) { database.runSync('DELETE FROM items WHERE id = ?', id); }
