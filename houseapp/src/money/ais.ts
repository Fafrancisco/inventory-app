export const institutions = [
  'ActivoBank',
  'Bankinter',
  'Trade Republic',
] as const;
export type Bank = (typeof institutions)[number];
export type Entry = {
  token?: string;
  date: string;
  dateKind?: 'transaction' | 'value';
  minor: number;
  currency: string;
  description: string;
};
export type Rejection =
  | 'pending'
  | 'status'
  | 'amount'
  | 'currency'
  | 'date'
  | 'direction'
  | 'conflict';
export type Summary = {
  scope?: string;
  otherBalance?: { minor: number; currency: string; type: string };
  diagnostic?: 'empty' | 'invalid' | 'multiple' | 'unsupported' | 'ok';
  rejected?: Partial<Record<Rejection, number>>;
  balance: { minor: number; currency: string; type: string } | null;
  rows: Entry[];
  skipped: number;
  duplicates: number;
  partial: boolean;
};
export type Connection = {
  bank: Bank;
  until: number;
  updated: number;
  accounts: Summary[];
  problem?: string;
  count: number;
  next: number;
  autoNext?: number;
};
// Older services sent a mixed quota in next. Only use the split contract.
export function manualDeadline(link: Connection): number {
  return Number.isSafeInteger(link.autoNext) &&
    Number.isSafeInteger(link.next) &&
    link.next > 0
    ? link.next
    : 0;
}
export type Panel = { links: Connection[]; supported: Bank[] };
export type Action = 'status' | 'refresh' | 'connect' | 'revoke' | 'catalogue';
type Amount = { amount?: string; currency?: string };
type Balance = { balance_type?: string; balance_amount?: Amount };
type Transaction = {
  entry_reference?: string;
  credit_debit_indicator?: string;
  status?: string;
  transaction_amount?: Amount;
  booking_date?: string;
  transaction_date?: string;
  value_date?: string;
  remittance_information?: string[];
};
function currencyOf(a?: Amount) {
  const c =
    typeof a?.currency === 'string' ? a.currency.trim().toUpperCase() : '';
  return ['EUR', 'GBP', 'USD', 'CHF'].includes(c) ? c : null;
}
function money(a?: Amount) {
  const currency = currencyOf(a);
  if (!currency || typeof a?.amount !== 'string') return null;
  // Extra trailing zeroes are exact. Never round a non-zero sub-cent amount.
  const parts = /^([+-]?)([0-9]{1,12})(?:\.([0-9]{1,2})0{0,16})?$/.exec(
    a.amount.trim(),
  );
  if (!parts) return null;
  const minor =
    Number(parts[2]) * 100 + Number((parts[3] ?? '').padEnd(2, '0'));
  return { currency, minor: parts[1] === '-' ? -minor : minor };
}
function recordDate(x: Transaction): Pick<Entry, 'date' | 'dateKind'> | null {
  for (const [kind, input] of [
    ['booking', x.booking_date],
    ['transaction', x.transaction_date],
    ['value', x.value_date],
  ] as const) {
    if (typeof input !== 'string') continue;
    const v = input.trim();
    if (
      !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(
        v,
      ) ||
      !Number.isFinite(Date.parse(v))
    )
      continue;
    const date = v.slice(0, 10);
    if (new Date(date).toISOString().slice(0, 10) !== date) continue;
    return kind === 'booking' ? { date } : { date, dateKind: kind };
  }
  return null;
}
// A new 30-day snapshot replaces its predecessor. Never match by date/amount.
export function normalize(
  balances: Balance[],
  items: Transaction[],
  partial = false,
): Summary {
  const selected = ['CLAV', 'ITAV', 'CLBD', 'ITBD']
    .map((type) => balances.find((b) => b.balance_type === type))
    .find(Boolean);
  const amount = money(selected?.balance_amount);
  const balance = amount ? { ...amount, type: selected!.balance_type! } : null;
  const seen = new Map<string, string>(),
    rows: Entry[] = [];
  let skipped = 0,
    duplicates = 0;
  const rejected: Partial<Record<Rejection, number>> = {};
  function reject(reason: Rejection) {
    skipped++;
    rejected[reason] = (rejected[reason] ?? 0) + 1;
  }
  for (const x of items) {
    const status =
      typeof x?.status === 'string' ? x.status.trim().toUpperCase() : '';
    if (status !== 'BOOK') {
      reject(status === 'PDNG' ? 'pending' : 'status');
      continue;
    }
    const a = money(x.transaction_amount);
    if (!a) {
      reject(
        x.transaction_amount?.currency && !currencyOf(x.transaction_amount)
          ? 'currency'
          : 'amount',
      );
      continue;
    }
    const flow =
      typeof x.credit_debit_indicator === 'string'
        ? x.credit_debit_indicator.trim().toUpperCase()
        : '';
    if (flow !== 'DBIT' && flow !== 'CRDT') {
      reject('direction');
      continue;
    }
    const when = recordDate(x);
    if (!when) {
      reject('date');
      continue;
    }
    const description =
      (Array.isArray(x.remittance_information)
        ? x.remittance_information
            .filter((s) => typeof s === 'string')
            .join(' ')
            .trim()
            .slice(0, 120)
        : '') || 'Sem descrição do banco';
    const row = {
      ...a,
      ...when,
      minor: Math.abs(a.minor) * (flow === 'DBIT' ? -1 : 1),
      description,
    };
    if (x.entry_reference) {
      const prev = seen.get(x.entry_reference);
      if (prev === JSON.stringify(row)) {
        duplicates++;
        continue;
      }
      if (prev) {
        partial = true;
        reject('conflict');
        continue;
      }
      seen.set(x.entry_reference, JSON.stringify(row));
    }
    rows.push(row);
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return {
    balance,
    rows: rows.slice(0, 100),
    duplicates,
    skipped,
    rejected,
    partial: partial || rows.length > 100 || (!!selected && !amount),
  };
}
export function validOrigin(value: string) {
  if (!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(value))
    throw Error('origin');
  return value;
}
export function bankURL(value: string) {
  const u = new URL(value);
  if (
    u.origin !== 'https://auth.enablebanking.com' ||
    u.username ||
    u.password ||
    !u.pathname.startsWith('/ais/')
  )
    throw Error('url');
  return u.href;
}
export function demoPanel(): Panel {
  const now = Date.now(),
    date = new Date().toISOString().slice(0, 10);
  return {
    supported: [...institutions],
    links: institutions.map((bank, i) => ({
      bank,
      count: 1,
      until: now + 30 * 86400000,
      updated: now,
      next: 0,
      autoNext: now + 21600000,
      accounts: [
        normalize(
          [
            {
              balance_type: 'CLAV',
              balance_amount: {
                currency: 'EUR',
                amount: ['1250.10', '845.00', '306.52'][i],
              },
            },
          ],
          [
            {
              status: 'BOOK',
              transaction_amount: {
                currency: 'EUR',
                amount: ['32.45', '17.50', '1.25'][i],
              },
              credit_debit_indicator: i === 2 ? 'CRDT' : 'DBIT',
              booking_date: date,
              remittance_information:
                i === 2 ? [] : [['Mercearia', 'Transportes'][i]],
            },
          ],
        ),
      ],
    })),
  };
}
