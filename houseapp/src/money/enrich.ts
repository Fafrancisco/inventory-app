import { parse, iso, cents, type Row } from './book.ts';
import type { Summary, Entry } from './ais.ts';
import { readTable } from './files.ts';

export type Note = {
  text: string;
  category: string;
  source: 'manual' | 'statement';
};
export type Notes = Record<string, Note>;
export const missing = (r: Entry) =>
  !r.description.trim() || r.description === 'Sem descrição do banco';
export function lineTitle(r: Entry) {
  return missing(r)
    ? r.minor < 0
      ? 'Saída'
      : r.minor > 0
        ? 'Entrada'
        : 'Movimento'
    : r.description;
}
const key = (date: string, n: number) => date + '_' + n;
// Use a fallback only for one unambiguous booked row in a complete snapshot.
export function identifiers(a: Summary) {
  return a.rows.map((r) => {
    if (r.token && /^[a-f0-9]{32}$/.test(r.token)) return 'r_' + r.token;
    if (
      a.partial ||
      a.skipped ||
      r.dateKind ||
      a.rows.filter(
        (v) =>
          v.currency === r.currency && v.minor === r.minor && v.date === r.date,
      ).length !== 1
    )
      return '';
    return 'd_' + r.currency + '_' + key(r.date, r.minor);
  });
}
export function match(a: Summary, rows: Row[], notes: Notes) {
  const keys = identifiers(a);
  const changes: { index: number; id: string; text: string }[] = [];
  let ambiguous = 0,
    existing = 0,
    outside = 0;
  for (const row of rows) {
    const matches = a.rows
      .map((r, i) => ({ r, i }))
      .filter(
        ({ r }) =>
          r.currency === 'EUR' && r.date === row.date && r.minor === row.cents,
      );
    if (!matches.length) {
      outside++;
      continue;
    }
    const { r, i } = matches[0],
      id = keys[i];
    if (
      matches.length !== 1 ||
      !id ||
      a.partial ||
      a.skipped ||
      r.dateKind ||
      rows.filter((v) => v.date === row.date && v.cents === row.cents)
        .length !== 1
    ) {
      ambiguous++;
      continue;
    }
    if (!missing(r) || notes[id]?.text) {
      existing++;
      continue;
    }
    changes.push({ index: i, id, text: row.label });
  }
  return { changes, ambiguous, existing, outside };
}
export function merge(
  notes: Notes,
  changes: ReturnType<typeof match>['changes'],
) {
  const result = { ...notes };
  for (const { id, text } of changes)
    if (!result[id]?.text)
      result[id] = {
        text,
        category: result[id]?.category || '',
        source: 'statement',
      };
  return result;
}
const months = [
  'jan feb mar apr may jun jul aug sep oct nov dec',
  'jan fev mar abr mai jun jul ago set out nov dez',
  'jan feb mär apr mai jun jul aug sep okt nov dez',
];
function dateOf(input: string) {
  const d = input
    .toLowerCase()
    .replace(/\bde\b/g, '')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const m = d.match(/^(\d{1,2}) ([a-zäç]+) (\d{4})$/);
  if (!m) return iso(input);
  const n =
    Math.max(...months.map((s) => s.split(' ').indexOf(m[2].slice(0, 3)))) + 1;
  return iso(m[1] + '/' + n + '/' + m[3]);
}
// On a cash statement the trailing number is the running balance. Never use it as the transaction.
function statementPDF(table: string[][]) {
  const result: Row[] = [];
  let prior: number | undefined,
    skipped = 0;
  const raw = table
    .map((line) => line.join(' '))
    .join(' ')
    .replace(/\s+/g, ' ');
  const dates = Array.from(
    raw.matchAll(
      /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d\d-\d\d|\d{1,2}\.? (?:de )?[A-Za-zäçÇ]{3,10}\.? (?:de )?\d{4})\b/g,
    ),
  );
  if (dates.length > 1000) throw Error();
  for (const [i, d] of dates.entries()) {
    const line = raw.slice(d.index! + d[0].length, dates[i + 1]?.index).trim();
    const money = Array.from(
      line
        .slice(0, 550)
        .matchAll(
          /(?:[+−-] *)?(?:(?:EUR|€) *)?(?:\d{1,3}(?:[. ]\d{3})+|\d+)[,.]\d{2}(?!\d)(?: *(?:EUR|€))?/gi,
        ),
    );
    if (!money.length) {
      prior = undefined;
      continue;
    }
    try {
      const date = dateOf(d[0]),
        label = line.slice(0, money[0].index).trim();
      if (
        !label ||
        label.length > 160 ||
        /\b(?:USD|CHF|GBP)\b|[$£]/i.test(
          line.slice(0, money[0].index! + money[0][0].length + 5),
        )
      )
        throw Error();
      const val = (s: string) => cents(s.replace(/EUR|€| /gi, ''));
      const n = val(money[0][0]);
      let amount = n;
      if (money.length > 1) {
        const running = val(money[1][0]),
          change = prior === undefined ? undefined : running - prior;
        prior = running;
        if (
          change !== undefined &&
          Math.abs(change) === Math.abs(n) &&
          (!/^[+−-]/.test(money[0][0]) || change === n)
        )
          amount = change;
        else if (!/^[+−-]/.test(money[0][0])) {
          skipped++;
          continue;
        }
      } else {
        prior = undefined;
        if (!/^[+−-]/.test(money[0][0])) {
          skipped++;
          continue;
        }
      }
      if (amount)
        result.push({ date, label, cents: amount, ref: '', category: '' });
    } catch {
      prior = undefined;
      skipped++;
    }
  }
  if (!result.length || result.length > 300) throw Error();
  return { rows: result, skipped };
}
export function statement(data: Uint8Array | string) {
  const { table, source } = readTable(data, true);
  if (source === 'PDF') return statementPDF(table);
  const head = table.findIndex((line) =>
    line.some((v) =>
      /^(date|data|booking date|datum|data movimento)$/i.test(v.trim()),
    ),
  );
  if (head >= 0) {
    table[head] = table[head].map((cell) => {
      const h = cell
        .toLowerCase()
        .trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s*(\(eur\)|€)$/, '');
      if (/^(money in|entrada(s)?( de dinheiro)?|gutschrift|credit)$/.test(h))
        return 'Crédito';
      if (/^(money out|saida(s)?( de dinheiro)?|lastschrift|debit)$/.test(h))
        return 'Débito';
      if (h === 'datum') return 'Data';
      if (h === 'beschreibung') return 'Descrição';
      if (h === 'betrag') return 'Valor';
      return cell;
    });
  }
  const { rows, errors } = parse(table, source);
  return { rows, skipped: errors.length };
}
