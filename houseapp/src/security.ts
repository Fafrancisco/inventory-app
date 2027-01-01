export const lifetime = 120_000;
// Bound to one mounted screen. No token, grant or unlocked state is persisted.
export function screenGate(now: () => number) {
  let epoch = 0,
    until = 0;
  function lock() {
    epoch++;
    until = 0;
  }
  function allowed() {
    if (!until) return false;
    const t = now();
    if (until <= t || t < until - lifetime) lock();
    return until !== 0;
  }
  return {
    lock,
    allowed,
    touch() {
      if (allowed()) until = now() + lifetime;
    },
    async unlock(prompt: () => Promise<boolean>) {
      lock();
      const request = epoch;
      try {
        if ((await prompt()) && epoch === request) {
          until = now() + lifetime;
          return true;
        }
      } catch {
        /* cancellation, no hardware or OS refusal */
      }
      return false;
    },
  };
}
