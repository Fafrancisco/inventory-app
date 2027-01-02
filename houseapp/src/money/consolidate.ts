import type { Connection, Entry, Summary, Bank } from './ais.ts';
export const day = 86400000;
export const dateOf = (at: number) => new Date(at).toISOString().slice(0, 10);
export type Point = {
  date: string;
  minor: number;
  type: string;
  currency: string;
};
export type Past = {
  scope: string;
  rows: Entry[];
  points: Point[];
  incomplete: boolean;
};
export type Archive = {
  proof: string;
  binding: string;
  until: number;
  updated: number;
  current: Summary[];
  past: Past[];
};
export type History = Partial<Record<Bank, Archive>>;
export function eligible(x: Connection, now: number) {
  return (
    !x.problem &&
    x.until > now &&
    x.updated > 0 &&
    x.updated <= now + 60000 &&
    x.updated + 6 * 3600000 > now &&
    x.count > 0
  );
}
export function reconcile(
  x: Connection,
  binding: string,
  proof: string,
  old?: Archive,
): Archive {
  if (
    x.accounts.length !== x.count ||
    !x.count ||
    new Set(x.accounts.map((a) => a.scope)).size !== x.count
  )
    throw Error('accounts');
  const prior =
    old?.binding === binding && old.until === x.until ? old : undefined;
  if (prior && prior.updated > x.updated) throw Error('stale');
  const from = dateOf(x.updated - 29 * day),
    cut = dateOf(x.updated - 179 * day),
    date = dateOf(x.updated);
  const past = x.accounts.map((a) => {
    const scope = a.scope;
    if (!scope || !/^[a-f0-9]{32}$/.test(scope)) throw Error('scope');
    const prev = prior?.past.find((p) => p.scope === scope);
    const points = (prev?.points ?? []).filter(
      (p) => p.date >= cut && p.date < date,
    );
    if (a.balance) points.push({ date, ...a.balance });
    // Replace the overlapping window as a whole. Two identical purchases can both be real.
    const refs = new Set(a.rows.map((r) => r.token).filter(Boolean));
    // A partial page may omit earlier booked entries. Carry forward only
    // dates outside its coverage or distinct provider references.
    const earliest = a.rows.reduce((d, r) => (r.date < d ? r.date : d), date);
    const older = (prev?.rows ?? []).filter((r) => {
      if (r.date < cut || (r.token && refs.has(r.token))) return false;
      if (r.date < from) return true;
      if (!a.partial && !a.skipped) return false;
      return (
        !a.rows.length ||
        r.date < earliest ||
        !!(r.token && a.rows.every((x) => x.token))
      );
    });
    const rows = [...a.rows.filter((r) => r.date >= cut), ...older].sort(
      (a, b) => b.date.localeCompare(a.date),
    );
    return {
      scope,
      rows: rows.slice(0, 3000),
      points,
      incomplete: !!(
        a.partial ||
        a.skipped ||
        rows.length > 3000 ||
        prev?.incomplete
      ),
    };
  });
  return {
    proof,
    binding,
    until: x.until,
    updated: x.updated,
    current: x.accounts,
    past,
  };
}
export function matchesConsent(
  x: Connection,
  h: Archive | undefined,
  binding: string,
  proof: string,
) {
  return (
    !!h &&
    h.proof === proof &&
    h.binding === binding &&
    x.until === h.until &&
    x.updated === h.updated &&
    x.count === h.current.length
  );
}
export function aggregate(
  accounts: { balance: Summary['balance']; points: Point[] }[],
  expected: number,
) {
  const balances = accounts.flatMap((a) => (a.balance ? [a.balance] : []));
  const types = new Set(balances.map((b) => b.type));
  const compatible =
    types.size === 1 &&
    balances.every((b) => b.currency === 'EUR') &&
    ['CLAV', 'ITAV', 'CLBD', 'ITBD'].includes(balances[0]?.type);
  const sum = balances.reduce((n, x) => n + x.minor, 0);
  const subtotal = compatible && Number.isSafeInteger(sum) ? sum : null;
  const complete =
    subtotal !== null && balances.length === expected && expected > 0;
  const series: { date: string; minor: number }[] = [];
  if (complete) {
    const dates = new Map<string, { count: number; minor: number }>();
    for (const a of accounts)
      for (const p of a.points) {
        if (p.currency !== 'EUR' || p.type !== balances[0].type) continue;
        const v = dates.get(p.date) ?? { count: 0, minor: 0 };
        dates.set(p.date, { count: v.count + 1, minor: v.minor + p.minor });
      }
    for (const [date, v] of dates)
      if (v.count === expected && Number.isSafeInteger(v.minor))
        series.push({ date, minor: v.minor });
    series.sort((a, b) => a.date.localeCompare(b.date));
  }
  return { subtotal, complete, series, count: balances.length };
}
export type Movement = Entry & {
  account: string;
  bank: Bank;
  category: string;
  title: string;
  transfer?: boolean;
};
export function detect(rows: Movement[]) {
  const map = new Map<string, Movement[]>();
  for (const r of rows) {
    if (!r.minor || r.dateKind) continue;
    const key = [r.date, r.currency, Math.abs(r.minor)].join('/');
    const group = map.get(key) ?? [];
    group.push(r);
    map.set(key, group);
  }
  const paired = new Set<Movement>();
  for (const group of map.values()) {
    const [a, b] = group;
    if (group.length !== 2 || a.account === b.account || a.minor !== -b.minor)
      continue;
    if (
      !/\b(transf|transfer|transferência|transferencia|trf|sepa)\b/i.test(
        a.title + ' ' + b.title,
      )
    )
      continue;
    paired.add(a);
    paired.add(b);
  }
  return rows
    .map((r) => ({ ...r, transfer: paired.has(r) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
