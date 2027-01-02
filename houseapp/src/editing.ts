let count = 0;
export function hold(active: boolean) {
  if (!active) return;
  count++;
  return () => {
    count--;
  };
}
export function editing() {
  return count > 0;
}
