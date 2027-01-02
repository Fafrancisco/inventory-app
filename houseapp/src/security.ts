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

// Navigation hints live only in this app instance. Never save a navigation
// stack, form values, authorisation parameters or financial data.
const tabs = ['index', 'inventory', 'shopping', 'finance', 'more'] as const;
const pages = [
  'Resumo',
  'Bancos',
  'Contas',
  'Movimentos',
  'Extratos',
  'Histórico',
  'Nova conta',
  'Novo',
] as const;
export function navigationMemory() {
  let owner: string | undefined;
  let tab: (typeof tabs)[number] = 'index';
  let finance: (typeof pages)[number] = 'Resumo';
  let settings = false;
  function reset() {
    owner = undefined;
    tab = 'index';
    finance = 'Resumo';
    settings = false;
  }
  return {
    reset,
    bind(uid: string) {
      if (uid !== owner) {
        reset();
        owner = uid;
      }
    },
    get tab() {
      return tab;
    },
    get finance() {
      return finance;
    },
    get settings() {
      return settings;
    },
    visit(name: string) {
      tab = tabs.find((t) => t === name) ?? 'index';
      if (tab !== 'more') settings = false;
      if (tab !== 'finance') finance = 'Resumo';
    },
    wallet(name: string) {
      finance = pages.find((p) => p === name) ?? 'Resumo';
    },
    openSettings() {
      settings = true;
    },
  };
}
