import type { Snapshot } from './import';
export type Data = Omit<Snapshot, 'uid'>;
export type Version = { rev: number; body: Data };
export type Choice = 'local' | 'remote';
const ordered = <T>(a: T[], key: (r: T) => string) =>
  a.slice().sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
export function canonical(d: Data): Data {
  return {
    items: ordered(
      d.items.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        minimum: i.minimum,
        unit: i.unit,
        location: i.location ?? '',
        archived_at: i.archived_at ?? null,
      })),
      (i) => i.id,
    ),
    products: ordered(
      d.products.map((p) => ({
        barcode: p.barcode,
        name: p.name,
        brand: p.brand ?? '',
        package_label: p.package_label ?? '',
        item_id: p.item_id,
        quantity: p.quantity,
      })),
      (p) => p.barcode,
    ),
    requests: ordered(
      d.requests.map((r) => ({
        id: r.id,
        name: r.name,
        location: r.location ?? '',
      })),
      (r) => r.id,
    ),
    locations: ordered(
      d.locations.map((l) => ({ name: l.name })),
      (l) => l.name,
    ),
  };
}
export const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
function groups(d: Data) {
  return d.items.map((i) => ({
    i,
    products: d.products.filter((p) => p.item_id === i.id),
  }));
}
// Keep the article total together with its barcode counts. Resolve divergent edits explicitly.
export function combine(
  base: Data,
  local: Data,
  remote: Data,
  choice?: Choice,
) {
  const conflicts: string[] = [];
  function rows<T>(
    a: T[],
    b: T[],
    c: T[],
    key: (x: T) => string,
    label: (x: T) => string,
  ) {
    const map = (v: T[]) => new Map(v.map((x) => [key(x), x]));
    const old = map(a),
      left = map(b),
      right = map(c);
    const out: T[] = [];
    for (const id of new Set([
      ...old.keys(),
      ...left.keys(),
      ...right.keys(),
    ])) {
      const x = old.get(id),
        y = left.get(id),
        z = right.get(id);
      let result = z;
      if (equal(x, z)) result = y;
      else if (!equal(x, y) && !equal(y, z)) {
        conflicts.push(label((y ?? z)!));
        if (choice === 'local') result = y;
      }
      if (result) out.push(result);
    }
    return out;
  }
  const g = rows(
    groups(base),
    groups(local),
    groups(remote),
    (x) => x.i.id,
    (x) => x.i.name,
  );
  const result = canonical({
    items: g.map((x) => x.i),
    products: g.flatMap((x) => x.products),
    requests: rows(
      base.requests,
      local.requests,
      remote.requests,
      (x) => x.id,
      (x) => x.name,
    ),
    locations: rows(
      base.locations,
      local.locations,
      remote.locations,
      (x) => x.name,
      (x) => x.name,
    ),
  });
  const unique = (v: string[]) => new Set(v).size === v.length;
  const norm = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const incompatible =
    !unique(result.products.map((p) => p.barcode)) ||
    !unique(result.requests.map((r) => r.name.toLowerCase())) ||
    !unique(result.locations.map((l) => norm(l.name)));
  return { result, conflicts, incompatible };
}
