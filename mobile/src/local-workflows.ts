import type { LocalDatabase } from './local-product-storage';
import type { Action } from './workflows';
export function initWorkflows(db: LocalDatabase) {
  db.execSync(
    'create table if not exists saved_locations(key text primary key not null,name text not null)',
  );
  if (
    !db
      .getAllSync<{ name: string }>('pragma table_info(items)')
      .some((c) => c.name === 'archived_at')
  )
    db.execSync('alter table items add column archived_at text');
  db.execSync(
    'create table if not exists shopping_requests(id text primary key,name text not null unique collate nocase,location text not null)',
  );
}
export function localAction(db: LocalDatabase, a: Action, newId: string) {
  db.withTransactionSync(() => {
    const check = (sql: string, ...args: (string | number)[]) => {
      db.runSync(sql, ...args);
      if (!db.getFirstSync<{ n: number }>('select changes() n')?.n)
        throw Error('Dados desatualizados');
    };
    switch (a.type) {
      case 'plan':
        return check(
          'insert into shopping_requests values(?,?,?)',
          newId,
          a.name,
          a.location,
        );
      case 'cancel':
        return check('delete from shopping_requests where id=?', a.id);
      case 'buy': {
        const row = db.getFirstSync<{ name: string; location: string }>(
          'select * from shopping_requests where id=?',
          a.id,
        );
        if (
          !row ||
          !Number.isInteger(a.quantity) ||
          a.quantity <= 0 ||
          a.quantity > 999999999
        )
          throw Error();
        if (a.target)
          check(
            "update items set quantity=round(quantity+?,3) where id=? and archived_at is null and unit='un' and quantity+?<=999999999.999",
            a.quantity,
            a.target,
            a.quantity,
          );
        else
          check(
            "insert into items(id,name,quantity,minimum,unit,location) values(?,?,?,0,'un',?)",
            newId,
            row.name,
            a.quantity,
            row.location,
          );
        return check('delete from shopping_requests where id=?', a.id);
      }
      case 'restore':
        return check(
          'update items set archived_at=null where id=? and archived_at=?',
          a.id,
          a.stamp,
        );
      case 'purge':
        db.runSync('delete from scanned_products where item_id=?', a.id);
        return check(
          'delete from items where id=? and archived_at=?',
          a.id,
          a.stamp,
        );
      case 'relink': {
        const p = db.getFirstSync<{ n: number }>(
          'select known_quantity n from scanned_products where item_id=? and barcode=?',
          a.id,
          a.barcode,
        );
        if (!p || a.id === a.target) throw Error();
        check(
          "update items set quantity=round(quantity-?,3) where id=? and archived_at is null and unit='un' and quantity>=?",
          p.n,
          a.id,
          p.n,
        );
        check(
          "update items set quantity=round(quantity+?,3) where id=? and archived_at is null and unit='un' and quantity+?<=999999999.999",
          p.n,
          a.target,
          p.n,
        );
        check(
          'update scanned_products set item_id=? where barcode=?',
          a.target,
          a.barcode,
        );
      }
    }
  });
}
