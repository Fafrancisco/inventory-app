import type { LocalDatabase } from './inventory/local-product-storage';
export type Snapshot = {
  uid: string;
  items: {
    id: string;
    name: string;
    quantity: number;
    minimum: number;
    unit: string;
    location: string;
    archived_at: string | null;
  }[];
  products: {
    barcode: string;
    name: string;
    brand: string | null;
    package_label: string | null;
    item_id: string;
    quantity: number;
  }[];
  requests: { id: string; name: string; location: string }[];
  locations: { name: string }[];
};
export function importCopy(
  db: LocalDatabase,
  copy: Snapshot,
  locationKey: (name: string) => string,
) {
  db.withTransactionSync(() => {
    db.execSync(
      'delete from scanned_products; delete from items; delete from shopping_requests; delete from saved_locations;',
    );
    for (const i of copy.items) {
      if (!Number.isFinite(i.quantity) || !Number.isFinite(i.minimum))
        throw Error();
      db.runSync(
        'insert into items(id,name,quantity,minimum,unit,location,archived_at) values(?,?,?,?,?,?,?)',
        i.id,
        i.name,
        i.quantity,
        i.minimum,
        i.unit,
        i.location ?? '',
        i.archived_at,
      );
    }
    for (const p of copy.products) {
      if (!Number.isInteger(p.quantity) || p.quantity < 0) throw Error();
      db.runSync(
        'insert into scanned_products(barcode,name,brand,size,item_id,known_quantity) values(?,?,?,?,?,?)',
        p.barcode,
        p.name,
        p.brand ?? '',
        p.package_label ?? '',
        p.item_id,
        p.quantity,
      );
    }
    for (const r of copy.requests)
      db.runSync(
        'insert into shopping_requests(id,name,location) values(?,?,?)',
        r.id,
        r.name,
        r.location ?? '',
      );
    for (const l of copy.locations)
      db.runSync(
        'insert into saved_locations values(?,?)',
        locationKey(l.name),
        l.name,
      );
    db.execSync(
      'create table if not exists imported(at integer);delete from imported;insert into imported values(unixepoch());',
    );
  });
}
