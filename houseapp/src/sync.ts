import { editing } from './editing';
import { database, state, profile } from './profile';
import { initialize, initializeScannedProducts } from './inventory/storage';
import { locationKey } from './inventory/places';
import { importCopy } from './import';
import {
  canonical,
  combine,
  equal,
  type Data,
  type Version,
  type Choice,
} from './merge';
import { request } from './google';

export function current(): Data {
  return canonical({
    items: database.getAllSync('select * from items'),
    products: database.getAllSync(
      'select barcode,name,brand,size as package_label,item_id,known_quantity as quantity from scanned_products',
    ),
    locations: database.getAllSync('select name from saved_locations'),
    requests: database.getAllSync('select * from shopping_requests'),
  });
}
export type Conflict = {
  remote: Version;
  local: Data;
  details: string;
  all: boolean;
  preferred: Data;
  other: Data;
  original: Data;
};
export type Status = { message: string; conflict?: Conflict; rev?: number };
export function engine(
  uid: string,
  valid: () => boolean,
  show: (s: Status) => void,
  changed: () => void,
  denied: () => void,
  initial: Awaited<ReturnType<typeof request>>,
) {
  let firstRead = true;
  initialize();
  initializeScannedProducts();
  state.execSync(
    'create table if not exists sync_base(id integer primary key check(id=1), doc text not null)',
  );
  const stored = state.getFirstSync<{ doc: string }>(
    'select doc from sync_base',
  );
  let base: Version | undefined = stored ? JSON.parse(stored.doc) : undefined;
  let busy = false,
    next = 0,
    conflict: Conflict | undefined;
  const live = () => valid() && profile() === uid;
  function remember(v: Version) {
    state.runSync(
      'insert or replace into sync_base values(1,?)',
      JSON.stringify(v),
    );
    base = v;
  }
  const synced = () =>
    show({
      message: 'Sincronizado · ' + new Date().toLocaleTimeString('pt-PT'),
      rev: base?.rev,
    });
  function apply(body: Data) {
    importCopy(database, { uid, ...body }, locationKey);
    changed();
  }
  async function tick(
    force = false,
    choice?: Choice,
    expectedConflict?: Conflict,
  ) {
    if (busy || editing() || !live() || (!force && conflict)) return;
    busy = true;
    try {
      const before = current();
      const dirty = base && !equal(before, base.body);
      if (!force && Date.now() < next && !dirty) return;
      if (!force && Date.now() < retry) return;
      if (
        choice &&
        (!conflict ||
          expectedConflict !== conflict ||
          !equal(before, conflict.local))
      ) {
        conflict = undefined;
        show({ message: 'A rever alterações recentes…' });
        next = 0;
        return;
      }
      const first = !base;
      let proposed: Data | null = dirty ? before : null;
      let rev = base?.rev ?? null;
      if (choice && conflict) {
        rev = conflict.remote.rev;
        proposed = choice === 'local' ? conflict.preferred : conflict.other;
        if (equal(proposed, conflict.remote.body)) {
          proposed = null;
          rev = -1;
        }
      }
      show({ message: 'A sincronizar…' });
      const reply = firstRead ? initial : await request(rev, proposed);
      firstRead = false;
      if (!live()) return;
      if (editing() && !reply.saved) {
        next = 0;
        return;
      }
      if (reply.uid !== uid) throw Error('access');
      next = Date.now() + 15000;
      retry = 0;
      const remote = {
        rev: reply.rev,
        body: canonical(reply.body ?? base!.body),
      };
      const local = current();
      conflict = undefined;
      if (reply.saved) {
        remember(remote);
        if (!equal(local, before)) {
          const rebased = combine(before, local, remote.body, 'local');
          if (!rebased.incompatible && !equal(rebased.result, local))
            apply(rebased.result);
          next = 0;
          show({ message: 'Alterações pendentes' });
          return;
        }
        if (!equal(local, remote.body)) apply(remote.body);
        synced();
        return;
      }
      if (!equal(local, before)) {
        next = 0;
        show({ message: 'Alterações pendentes' });
        return;
      }
      if (choice && rev === -1 && reply.rev === expectedConflict?.remote.rev) {
        apply(remote.body);
        remember(remote);
        synced();
        return;
      }
      const existing = database.getFirstSync(
        "select 1 from sqlite_master where type='table' and name='imported'",
      );
      const original =
        base?.body ?? expectedConflict?.original ?? canonical(reply.seed!);
      if (
        (first && !existing) ||
        equal(local, original) ||
        equal(local, remote.body)
      ) {
        if (!equal(local, remote.body) || !existing) apply(remote.body);
        if (base?.rev !== remote.rev) remember(remote);
        synced();
        return;
      }
      const merge = combine(original, local, remote.body, 'local');
      const other = combine(original, local, remote.body, 'remote');
      const all = merge.incompatible || other.incompatible;
      if (first || merge.conflicts.length || all) {
        const details = first
          ? 'Existem alterações da antiga cópia pessoal.'
          : 'Edições simultâneas · ' + merge.conflicts.slice(0, 4).join(', ');
        conflict = {
          remote,
          local,
          all: all || first,
          original,
          preferred: all ? local : merge.result,
          other: first || all ? remote.body : other.result,
          details,
        };
        show({ message: 'Escolhe a versão a manter', conflict });
        return;
      }
      // Only disjoint changes can be automatically rebased on a newer revision.
      if (!equal(local, merge.result)) apply(merge.result);
      remember(remote);
      next = 0;
      show({ message: 'A combinar alterações…' });
    } catch (e) {
      if (!live()) return;
      if (e instanceof Error && e.message === 'access') {
        denied();
        return;
      }
      retry = Date.now() + 15000;
      next = 0;
      show({
        message:
          'Sem sincronização. Dados locais guardados. Volto a tentar em 15 s.',
        conflict,
      });
    } finally {
      busy = false;
    }
  }
  let retry = 0;
  return tick;
}
