import { institutions } from './ais.ts';
export type Row = {
  date: string;
  label: string;
  cents: number;
  ref: string;
  category: string;
};
export type Batch = {
  kind: 'batch';
  account: number;
  source: 'Manual' | 'CSV' | 'XLSX' | 'PDF';
  rows: Row[];
  skipped: number;
  to?: number;
};
export type Op =
  | Batch
  | { kind: 'account'; name: string; opening: number }
  | { kind: 'undo'; target: number };
export type Event = { id: number; at: string; op: Op };
export const banks = [...institutions];
export const categories = [
  'Outros',
  'Alimentação',
  'Casa',
  'Transportes',
  'Saúde',
  'Lazer',
  'Salário',
  'Juros',
];
export function cents(value: string) {
  const s = value
    .trim()
    .replace(/^(EUR|€)\s*|\s*(EUR|€)$/gi, '')
    .replace(/−/g, '-');
  if (
    !/^[+-]?(?:\d+|\d{1,3}(?:[ .\u00a0]\d{3})+,\d{1,2})(?:[.,]\d{1,2})?$/.test(
      s,
    ) ||
    /[,].*[,.]/.test(s)
  )
    throw Error('valor');
  const [whole, f = ''] = (
    s.includes(',') ? s.replace(/[ .\u00a0]/g, '').replace(',', '.') : s
  )
    .replace(/^[+-]/, '')
    .split('.');
  const amount = Number(whole) * 100 + Number(f.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount >= 1e11) throw Error('valor');
  return s.startsWith('-') ? -amount : amount;
}
export function iso(value: string) {
  const parts = value.trim().split(/[./-]/);
  if (parts[0].length !== 4) parts.reverse();
  const date = parts.map((p) => p.padStart(2, '0')).join('-');
  if (
    !/^(19|20|21)\d\d-\d\d-\d\d$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw Error('data');
  return date;
}
export function today() {
  const d = new Date();
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function ledger(events: Event[]) {
  const voided = new Set(
    events.flatMap((e) => (e.op.kind === 'undo' ? [e.op.target] : [])),
  );
  const accounts = new Map<number, { name: string; balance: number }>();
  const lines: (Row & { account: number; batch: number; transfer: boolean })[] =
    [];
  for (const { id, op } of events) {
    if (op.kind === 'account')
      accounts.set(id, { name: op.name, balance: op.opening });
    if (op.kind !== 'batch' || voided.has(id)) continue;
    for (const row of op.rows) {
      accounts.get(op.account)!.balance += row.cents;
      lines.push({ ...row, account: op.account, batch: id, transfer: !!op.to });
      if (op.to) {
        accounts.get(op.to)!.balance -= row.cents;
        lines.push({
          ...row,
          cents: -row.cents,
          account: op.to,
          batch: id,
          transfer: true,
        });
      }
    }
  }
  lines.sort((a, b) => b.date.localeCompare(a.date) || b.batch - a.batch);
  return { accounts, lines, voided };
}
export function totals(lines: ReturnType<typeof ledger>['lines']) {
  let income = 0,
    expenses = 0;
  const groups = new Map<string, number>();
  for (const l of lines) {
    if (l.transfer) continue;
    if (l.cents > 0) income += l.cents;
    else {
      expenses -= l.cents;
      groups.set(l.category, (groups.get(l.category) ?? 0) - l.cents);
    }
  }
  return { income, expenses, groups: [...groups].sort((a, b) => b[1] - a[1]) };
}
export function review(rows: Row[], old: Row[]) {
  const key = (r: Row) =>
    JSON.stringify([
      r.date,
      r.cents,
      r.label.trim().toLowerCase().replace(/\s+/g, ' '),
    ]);
  const refs = new Map(old.filter((r) => r.ref).map((r) => [r.ref, key(r)]));
  const counts = new Map<string, number>();
  for (const r of old) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1);
  return rows.map((r) => {
    const k = key(r);
    if (r.ref) {
      const previous = refs.get(r.ref);
      refs.set(r.ref, k);
      if (previous !== undefined)
        return previous === k ? 'Repetido' : 'Referência em conflito';
      if (!old.some((o) => !o.ref && key(o) === k)) return '';
    }
    const n = counts.get(k) ?? 0;
    counts.set(k, n - 1);
    return n > 0 ? 'Possível repetição' : '';
  });
}
export function example(): Event[] {
  const at = new Date().toISOString();
  const ops: Op[] = banks.map((name, i) => ({
    kind: 'account',
    name,
    opening: [20100, 30400, 50000][i],
  }));
  for (const [i, c] of [158000, -7254, -3150, 420].entries())
    ops.push({
      kind: 'batch',
      account: [1, 1, 2, 3][i],
      source: 'Manual',
      skipped: 0,
      rows: [
        {
          date: today(),
          cents: c,
          label: ['Vencimento', 'Supermercado', 'Passe', 'Juros'][i],
          ref: '',
          category: categories[[6, 1, 3, 7][i]],
        },
      ],
    });
  return ops.map((op, i) => ({ op, id: i + 1, at }));
}
export function parse(table: string[][], source: Batch['source']) {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z]/g, '');
  let d = 0,
    l = 1,
    a = 2,
    debit = -1,
    credit = -1,
    ref = -1,
    currency = -1,
    start = 0,
    width = 0;
  for (const [i, line] of table.slice(0, 25).entries()) {
    const h = line.map(norm);
    const find = (pattern: RegExp) => h.findIndex((x) => pattern.test(x));
    const date = find(
      /^(data|datamovimento|datamov|datavalor|date|bookingdate)$/,
    );
    if (date < 0) continue;
    d = date;
    l = find(
      /^(descricao|descricaodomovimento|descritivo|movimento|detalhe|description|details|texto|name)$/,
    );
    a = find(/^(valor|montante|amount|importancia)(eur)?$/);
    debit = find(/^debito(eur)?$/);
    credit = find(/^credito(eur)?$/);
    ref = find(/^(id|referencia|reference|transactionid)$/);
    currency = find(/^(currency|moeda|divisa)$/);
    if (l < 0 || (a < 0 && (debit < 0 || credit < 0))) throw Error();
    start = i + 1;
    width = line.length;
    break;
  }
  const rows: Row[] = [],
    errors: number[] = [];
  for (let i = start; i < table.length; i++) {
    const line = table[i];
    if (!line.some(Boolean)) continue;
    try {
      if (width ? line.length > width : line.length !== 3) throw Error();
      if (currency >= 0 && line[currency]?.toUpperCase() !== 'EUR')
        throw Error();
      let dt = line[d];
      if (source === 'XLSX' && /^\d{5}$/.test(dt))
        dt = new Date((Number(dt) - 25569) * 86400000)
          .toISOString()
          .slice(0, 10);
      const label = line[l]?.trim(),
        id = line[ref] ?? '';
      const out = a < 0 ? cents(line[debit] || '0') : 0,
        inc = a < 0 ? cents(line[credit] || '0') : 0;
      const amount = a < 0 ? inc - Math.abs(out) : cents(line[a]);
      if (
        !label ||
        label.length > 160 ||
        id.length > 100 ||
        !amount ||
        inc < 0 ||
        (inc && out)
      )
        throw Error();
      rows.push({
        date: iso(dt),
        label,
        cents: amount,
        ref: id,
        category: 'Outros',
      });
    } catch {
      errors.push(i + 1);
    }
  }
  if (!rows.length || rows.length > 300 || errors.length + rows.length > 999)
    throw Error();
  return { rows, errors };
}
