export const institutions = [
  'ActivoBank',
  'Bankinter',
  'Trade Republic',
] as const;
export type Bank = (typeof institutions)[number];
export type Entry = {
  date: string;
  minor: number;
  currency: string;
  description: string;
};
export type Summary = {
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
};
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
  remittance_information?: string[];
};
function money(a?: Amount) {
  if (
    !a ||
    typeof a.amount !== 'string' ||
    !/^-?\d{1,12}(?:\.\d{1,2})?$/.test(a.amount) ||
    !a.currency ||
    !['EUR', 'GBP', 'USD', 'CHF'].includes(a.currency)
  )
    return null;
  const [whole, fraction = ''] = a.amount.replace(/^-/, '').split('.');
  return {
    currency: a.currency,
    minor:
      (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) *
      (a.amount.startsWith('-') ? -1 : 1),
  };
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
  for (const x of items) {
    const a = money(x.transaction_amount),
      date = x.booking_date,
      flow = x.credit_debit_indicator;
    if (
      !a ||
      !date ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      x.status !== 'BOOK' ||
      (flow !== 'DBIT' && flow !== 'CRDT')
    ) {
      skipped++;
      continue;
    }
    const description =
      x.remittance_information
        ?.filter((s) => typeof s === 'string')
        .join(' ')
        .trim()
        .slice(0, 120) || 'Sem descrição do banco';
    const row = {
      ...a,
      date,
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
        skipped++;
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
      next: now + 21600000,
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
