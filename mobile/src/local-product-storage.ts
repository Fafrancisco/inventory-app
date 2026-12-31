import type { Item } from './domain';
import type { ProductStock } from './product-stock';

// The same operations run against Expo SQLite and an isolated SQLite test database.
type Value = string | number | null;
export type LocalDatabase = {
  execSync(sql: string): unknown;
  runSync(sql: string, ...args: Value[]): unknown;
  getFirstSync<T>(sql: string, ...args: Value[]): T | null;
  getAllSync<T>(sql: string, ...args: Value[]): T[];
  withTransactionSync(action: () => void): void;
};
export const SELECT_PRODUCT =
  'SELECT barcode,name,brand,size,item_id as itemId,known_quantity as count FROM scanned_products';
export const chooseProductMessage = 'Escolhe o produto que consumiste.';

export function initializeLocalProducts(db: LocalDatabase) {
  db.execSync(
    `PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS scanned_products (barcode TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, brand TEXT NOT NULL, size TEXT NOT NULL, item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, known_quantity INTEGER NOT NULL DEFAULT 0 CHECK(known_quantity >= 0));`,
  );
  // Older development installs contain associations but cannot tell us their stock.
  const columns = db.getAllSync<{ name: string }>(
    'PRAGMA table_info(scanned_products)',
  );
  if (!columns.some((column) => column.name === 'known_quantity'))
    db.execSync(
      'ALTER TABLE scanned_products ADD COLUMN known_quantity INTEGER NOT NULL DEFAULT 0 CHECK(known_quantity >= 0)',
    );
}
export function initializeLocalShopping(db: LocalDatabase) {
  const columns = db.getAllSync<{ name: string }>('PRAGMA table_info(items)');
  if (!columns.some(column => column.name === 'manual_shopping'))
    db.execSync('ALTER TABLE items ADD COLUMN manual_shopping INTEGER NOT NULL DEFAULT 0 CHECK(manual_shopping IN (0,1))');
}

export function setShopping(
  db: LocalDatabase, itemId: string, selected: boolean, purchase = 0,
) {
  if (!Number.isFinite(purchase) || purchase < 0 || (selected && purchase !== 0))
    throw new Error('Quantidade inválida.');
  db.withTransactionSync(() => {
    const item = db.getFirstSync<Item>(
      'SELECT id,name,quantity,minimum,unit,location FROM items WHERE id=?', itemId,
    );
    if (!item) throw new Error('Artigo não encontrado.');
    const quantity = Math.round((item.quantity + purchase) * 1000) / 1000;
    if (quantity > 999999999) throw new Error('A quantidade excede o limite.');
    if (purchase > 0) assertItemStock(db, { ...item, quantity });
    db.runSync(
      'UPDATE items SET manual_shopping=?, quantity=? WHERE id=?',
      selected ? 1 : 0, quantity, itemId,
    );
  });
}

export function listLocalProducts(
  db: LocalDatabase,
  itemId: string,
): ProductStock[] {
  return db.getAllSync<ProductStock>(
    `${SELECT_PRODUCT} WHERE item_id=? ORDER BY name, barcode`,
    itemId,
  );
}
export function knownStock(db: LocalDatabase, itemId: string): number {
  return (
    db.getFirstSync<{ total: number }>(
      'SELECT COALESCE(SUM(known_quantity),0) as total FROM scanned_products WHERE item_id=?',
      itemId,
    )?.total ?? 0
  );
}
export function assertItemStock(db: LocalDatabase, item: Item) {
  const total = knownStock(db, item.id);
  if (total > 0 && item.unit !== 'un')
    throw new Error(
      'Não é possível alterar a unidade enquanto existem embalagens identificadas.',
    );
  if (item.quantity < total) throw new Error(chooseProductMessage);
}
export function adjustItem(db: LocalDatabase, itemId: string, delta: number) {
  db.withTransactionSync(() => {
    const item = db.getFirstSync<Item>(
      'SELECT id,name,quantity,minimum,unit,location FROM items WHERE id=?',
      itemId,
    );
    if (!item || !Number.isFinite(delta))
      throw new Error('Não foi possível ajustar o artigo.');
    const quantity = Math.max(
      0,
      Math.round((item.quantity + delta) * 1000) / 1000,
    );
    if (quantity > 999999999) throw new Error('A quantidade excede o limite.');
    assertItemStock(db, { ...item, quantity });
    db.runSync('UPDATE items SET quantity=? WHERE id=?', quantity, itemId);
  });
}
export function changeProductStock(
  db: LocalDatabase,
  itemId: string,
  barcode: string,
  delta: number,
) {
  if (!Number.isSafeInteger(delta) || delta === 0)
    throw new Error('Indica um número inteiro de embalagens.');
  db.withTransactionSync(() => {
    const item = db.getFirstSync<Item>(
      'SELECT id,name,quantity,minimum,unit,location FROM items WHERE id=?',
      itemId,
    );
    const product = db.getFirstSync<ProductStock>(
      `${SELECT_PRODUCT} WHERE barcode=? AND item_id=?`,
      barcode,
      itemId,
    );
    if (!item || !product || item.unit !== 'un')
      throw new Error('Produto indisponível.');
    if (product.count + delta < 0 || item.quantity + delta < 0)
      throw new Error('Não existem embalagens suficientes deste produto.');
    if (
      item.quantity + delta > 999999999 ||
      !Number.isSafeInteger(product.count + delta)
    )
      throw new Error('A quantidade excede o limite.');
    db.runSync(
      'UPDATE scanned_products SET known_quantity=known_quantity+? WHERE barcode=? AND item_id=?',
      delta,
      barcode,
      itemId,
    );
    db.runSync(
      'UPDATE items SET quantity=quantity+? WHERE id=?',
      delta,
      itemId,
    );
  });
}

export function addLocalProduct(
  db: LocalDatabase,
  product: Omit<ProductStock, 'count'>,
  newItem: Item | null,
) {
  db.withTransactionSync(() => {
    const existing = db.getFirstSync<ProductStock>(
      `${SELECT_PRODUCT} WHERE barcode=?`,
      product.barcode,
    );
    if (existing && existing.itemId !== product.itemId)
      throw new Error('Este produto já está associado a outro artigo.');
    if (newItem) {
      if (
        newItem.id !== product.itemId ||
        newItem.unit !== 'un' ||
        newItem.quantity !== 0
      )
        throw new Error('Artigo inválido.');
      db.runSync(
        'INSERT INTO items (id,name,quantity,minimum,unit,location) VALUES (?,?,?,?,?,?)',
        newItem.id,
        newItem.name,
        newItem.quantity,
        newItem.minimum,
        newItem.unit,
        newItem.location,
      );
    }
    const item = db.getFirstSync<Item>(
      'SELECT id,name,quantity,minimum,unit,location FROM items WHERE id=?',
      product.itemId,
    );
    if (!item || item.unit !== 'un' || item.quantity >= 999999999)
      throw new Error('Escolhe um artigo contabilizado em unidades.');
    db.runSync(
      'INSERT INTO scanned_products (barcode,name,brand,size,item_id,known_quantity) VALUES (?,?,?,?,?,0) ON CONFLICT(barcode) DO UPDATE SET name=excluded.name,brand=excluded.brand,size=excluded.size',
      product.barcode,
      product.name,
      product.brand,
      product.size,
      product.itemId,
    );
    db.runSync(
      'UPDATE items SET quantity=quantity+1 WHERE id=?',
      product.itemId,
    );
    db.runSync(
      'UPDATE scanned_products SET known_quantity=known_quantity+1 WHERE barcode=? AND item_id=?',
      product.barcode,
      product.itemId,
    );
  });
}

