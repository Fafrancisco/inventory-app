import { cents, iso, parse } from './book.ts';
import { readTable } from './files.ts';
import type { Bank, Entry } from './ais.ts';
import { strFromU8 } from 'fflate';
export type Line = Entry & {
  after?: number;
  valueDate?: string;
  kind?: string;
};
export type Batch = { rows: Line[]; opening?: number; closing?: number };
const amount = (s: string) => cents(s.replace(/\s/g, ''));
function verify(rows: Line[], opening?: number, closing?: number) {
  if (!rows.length || rows.length > 3000) throw Error('format');
  let balance = opening;
  for (const [i, r] of rows.entries()) {
    if (
      !r.description ||
      !Number.isSafeInteger(r.minor) ||
      !r.minor ||
      r.currency !== 'EUR' ||
      (i && r.date < rows[i - 1].date)
    )
      throw Error('format');
    if (balance !== undefined) {
      balance += r.minor;
      if (balance !== r.after) throw Error('balance');
    }
  }
  if (balance !== closing) throw Error('balance');
  return { rows, opening, closing };
}
function bankinter(a: string[]) {
  if (!a[0]?.includes('Bankinter') || !a.includes('Data Movimento'))
    throw Error('bank');
  const rows: Line[] = [];
  for (let i = 0; i < a.length; i++) {
    if (!/^\d\d-\d\d-\d{4}$/.test(a[i])) continue;
    const [date, valueDate, description, kind, m, cur, end, out, last] =
      a.slice(i, i + 9);
    const after = amount(end);
    const debit = m === '-' && cur === '-' && end === last;
    if (!debit && (cur !== 'EUR' || out !== '-' || last !== '-'))
      throw Error('layout');
    const n = amount(debit ? out : m);
    if (n <= 0) throw Error('amount');
    rows.push({
      date: iso(date),
      valueDate: iso(valueDate),
      description,
      kind,
      minor: debit ? -n : n,
      currency: 'EUR',
      after,
    });
    i += 8;
  }
  if (!rows.length) throw Error('format');
  return verify(
    rows,
    rows[0].after! - rows[0].minor,
    rows[rows.length - 1]?.after,
  );
}
const months = 'jan fev mar abr mai jun jul ago set out nov dez'.split(' ');
function trade(a: string[]) {
  const start = a.indexOf('Conta corrente'),
    stop = a.indexOf('SÍNTESE DO BALANÇO');
  if (start < 0 || stop < start || !a[0].includes('TRADE REPUBLIC'))
    throw Error('bank');
  const [opening, plus, minus, closing] = a
    .slice(start + 1, start + 5)
    .map(amount);
  const rows: Line[] = [];
  let last = opening;
  for (let i = start + 5; i < stop; i++) {
    if (!/^20\d\d$/.test(a[i])) continue;
    const prev = a[i - 1].includes(' ') ? a[i - 1] : a[i - 2] + ' ' + a[i - 1];
    const parts = prev.match(/^(\d{1,2})\s+([a-z]{3})\.$/);
    if (!parts) continue;
    const date = iso(
      a[i] + '-' + (months.indexOf(parts[2]) + 1) + '-' + parts[1],
    );
    let j = i + 2;
    while (
      j < stop &&
      j - i < 15 &&
      !(/^[\d\s]+,\d\d\s*€$/.test(a[j]) && /^[\d\s]+,\d\d\s*€$/.test(a[j + 1]))
    )
      j++;
    if (j >= stop || j - i >= 15) throw Error('layout');
    const after = amount(a[j + 1]),
      minor = after - last;
    if (Math.abs(minor) !== amount(a[j])) throw Error('balance');
    const card = a[i + 2] === 'com cartão';
    const kind = card ? 'Cartão' : a[i + 1];
    const description = a
      .slice(i + (card ? 3 : 2), j)
      .join(' ')
      .replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, '[conta]');
    rows.push({ date, description, kind, minor, currency: 'EUR', after });
    last = after;
    i = j + 1;
  }
  if (
    rows.reduce((n, r) => n + Math.max(0, r.minor), 0) !== plus ||
    opening + plus - minus !== closing
  )
    throw Error('balance');
  return verify(rows, opening, closing);
}
export function activo(text: string) {
  const header = text.match(
    /EXTRATO DE (20\d\d)\/\d\d\/\d\d A (20\d\d)\/\d\d\/\d\d/,
  );
  if (!header || header[1] !== header[2] || !text.includes('ActivoBank'))
    throw Error('bank');
  const num = (s: string) => amount(s.replace(/ /g, ''));
  const start = text.match(/SALDO INICIAL +([\d ]+\.\d\d)/),
    end = text.match(/SALDO FINAL +([\d ]+\.\d\d)/);
  if (!start || !end) throw Error('layout');
  let last = num(start[1]);
  const rows: Line[] = [];
  for (const line of text.slice(start.index, end.index).split(/\r?\n/)) {
    const m = line.match(
      /\b(\d{1,2}\.\d\d) +(\d{1,2}\.\d\d) +(.+?) {2,}(\d{1,3}(?: \d{3})*\.\d\d) {2,}(\d{1,3}(?: \d{3})*\.\d\d)\s*$/,
    );
    if (!m) continue;
    const after = num(m[5]),
      minor = after - last;
    if (Math.abs(minor) !== num(m[4])) throw Error('balance');
    const date = iso(header[1] + '.' + m[1]);
    rows.push({
      date,
      valueDate: iso(
        (m[1].startsWith('1.') && m[2].startsWith('12.')
          ? Number(header[1]) - 1
          : header[1]) +
          '.' +
          m[2],
      ),
      description: m[3].replace(/\s+/g, ' '),
      minor,
      currency: 'EUR',
      after,
    });
    last = after;
  }
  return verify(rows, num(start[1]), num(end[1]));
}
export function annual(data: Uint8Array, bank: Bank): Batch {
  if (!data.length || data.length > 2000000) throw Error('size');
  const pdf = strFromU8(data.slice(0, 5), true) === '%PDF-';
  if (bank === 'ActivoBank' && !pdf && data[0] !== 80) {
    const raw = strFromU8(data);
    if (raw.includes('SALDO INICIAL')) return activo(raw);
  }
  if (pdf && bank === 'ActivoBank') throw Error('ab');
  const { table, source } = readTable(data, true);
  if (source === 'PDF')
    return bank === 'Trade Republic'
      ? trade(table.flat())
      : bankinter(table.flat());
  const { rows, errors } = parse(table, source);
  if (errors.length) throw Error('incomplete');
  return verify(
    rows
      .map((r) => ({
        date: r.date,
        minor: r.cents,
        description: r.label,
        currency: 'EUR',
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  );
}
