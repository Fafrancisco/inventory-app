import { ok, err } from '@fafrancisco/core';
export type Ticket = {
  id: string;
  ticket: string;
  until: number;
  notified?: boolean;
};
export function activeTicket(r: unknown, now: number): r is Ticket {
  const v = r as Ticket;
  return (
    !!v &&
    typeof v.id === 'string' &&
    /^[a-f0-9]{64}$/.test(v.id) &&
    typeof v.ticket === 'string' &&
    /^[a-f0-9]{32}$/.test(v.ticket) &&
    Number.isSafeInteger(v.until) &&
    v.until > now &&
    v.until <= now + 630000
  );
}
export const payload = (r: Ticket) => 'LAB224.' + r.ticket;
export function match(data: string, requests: Ticket[], now: number) {
  const result = requests.filter(
    (r) => activeTicket(r, now) && data === payload(r),
  );
  return result.length === 1 ? ok(result[0]) : err('invalid');
}
export const short = (r: Ticket) => r.ticket.slice(0, 8).toUpperCase();
