type Line = { date: string; cents: number };
export function trend(
  balance: number,
  lines: Line[],
  end: string,
  period: number,
) {
  const day = 86400000,
    finish = Date.parse(end + 'T00:00:00Z');
  const start = new Date(finish);
  if (period === 6) {
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - 5);
    // Six monthly buckets including the current partial month.
    start.setUTCDate(0);
  } else start.setUTCDate(start.getUTCDate() - period);
  const byDate = new Map<string, number>();
  let current = balance;
  for (const x of lines) {
    if (x.date > end) current -= x.cents;
    else byDate.set(x.date, (byDate.get(x.date) ?? 0) + x.cents);
  }
  const points = [];
  for (let at = finish; at >= +start; at -= day) {
    const date = new Date(at).toISOString().slice(0, 10);
    if (period !== 6 || at === finish || new Date(at + day).getUTCDate() === 1)
      points.unshift({ date, value: current });
    current -= byDate.get(date) ?? 0;
  }
  return points;
}
