import type { Line, Batch } from './annual.ts';
import type { Bank, Entry } from './ais.ts';
export type Folder = {
  bank: Bank;
  imports: Batch[];
  feed: Entry[];
  updated: number;
};
export type Folders = Record<string, Folder>;
export function classify(r: Line) {
  const t = r.description.toLowerCase();
  if (r.kind === 'Juros') return 'Juros';
  if (r.kind === 'Comércio') return 'Investimentos';
  if (r.kind === 'Ganhos' && /dividend/.test(t)) return 'Dividendos';
  if (r.kind === 'Recompensa') return 'Recompensas';
  if (/uber\s*\*?\s*eats|glovo/.test(t)) return 'Restauração';
  if (/\b(continente|lidl|aldi|mercadona|pingo doce)\b/.test(t))
    return 'Supermercado';
  if (/\b(uber|bolt|transtejo|carris)\b/.test(t)) return 'Transportes';
  if (/\b(netflix|spotify|disneyplus|openai)\b/.test(t)) return 'Subscrições';
  if (/imposto do selo|com\. man\. cont/.test(t)) return 'Impostos e comissões';
  if (/\bemprestimo\b/.test(t)) return 'Empréstimos';
  return '';
}
export function attach(folder: Folder, batch: Batch) {
  const start = batch.rows[0].date,
    end = batch.rows[batch.rows.length - 1].date;
  for (const h of folder.imports) {
    if (h.rows[0].date <= end && h.rows[h.rows.length - 1].date >= start) {
      if (JSON.stringify(h) === JSON.stringify(batch)) throw Error('repeat');
      throw Error('overlap');
    }
  }
  return { ...folder, imports: [...folder.imports, batch] };
}
export function combine(folder: Folder, live: Entry[] = [], from?: string) {
  const liveDates = new Set(live.map((r) => r.date));
  const incoming = new Set(live.map((r) => r.token).filter(Boolean));
  const bank = from
    ? [
        ...live,
        ...folder.feed.filter(
          (r) =>
            r.date < from &&
            !liveDates.has(r.date) &&
            (!r.token || !incoming.has(r.token)),
        ),
      ]
    : folder.feed;
  const rows: Line[] = [],
    entries = folder.imports.flatMap((b) => b.rows);
  const key = (r: Entry) => [r.date, r.currency, r.minor].join('/');
  const groups = new Map<string, Line[]>();
  for (const r of entries) {
    const k = key(r);
    const group = groups.get(k) ?? [];
    group.push(r);
    groups.set(k, group);
  }
  let matches = 0,
    ambiguous = 0;
  const counts = new Map<string, number>();
  for (const r of bank) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1);
  for (const r of bank) {
    const group = groups.get(key(r));
    if (!group?.length) {
      rows.push(r);
      continue;
    }
    if (counts.get(key(r)) === 1 && group.length === 1 && !r.dateKind) {
      const richer = group.shift()!;
      rows.push({
        ...richer,
        ...r,
        description:
          !r.description || r.description === 'Sem descrição do banco'
            ? richer.description
            : r.description,
      });
      matches++;
    } else {
      // Retain both sources independently. In the combined list prefer statement
      // rows up to their multiplicity without assigning a potentially wrong token.
      ambiguous++;
      rows.push(group.shift()!);
    }
  }
  for (const rest of groups.values()) rows.push(...rest);
  return {
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    matches,
    ambiguous,
  };
}
