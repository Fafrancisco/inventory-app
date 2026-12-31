import type { Item } from './domain';
export type Action =
  | { type: 'plan'; name: string; location: string }
  | { type: 'buy'; id: string; quantity: number; target?: string }
  | { type: 'cancel'; id: string }
  | { type: 'relink'; id: string; target: string; barcode: string }
  | { type: 'restore' | 'purge'; id: string; stamp: string };
export type Act = (action: Action) => Promise<boolean>;
export function planned(row: Pick<Item, 'name' | 'id' | 'location'>): Item {
  return { ...row, planned: true, unit: 'un', minimum: 0, quantity: 0 };
}
export function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}
// Reuse existing shopping requests, including those created before the inventory shortcut.
export function shoppingPlanForItem(
  item: Item,
  all: Item[],
  fallbackLocation: string,
): Action | null {
  if (
    item.quantity <= item.minimum ||
    all.some((row) => row.planned && normalize(row.name) === normalize(item.name))
  ) {
    return null;
  }
  return {
    type: 'plan',
    name: item.name,
    location: item.location.trim() || fallbackLocation,
  };
}
const aisles: [string, RegExp][] = [
  ['Congelados', /congelad|gelado|sorvete/],
  [
    'Fruta e legumes',
    /^(maca|banana|pera|laranja|tomate|cebola|alho|cenoura|alface|batata|abacate|espinafre|brocolo|limao|morango|couve|pepino)s?\b/,
  ],
  [
    'Talho e peixaria',
    /^(frango|bife|carne|porco|peru|salmao|bacalhau|peixe|pescada)\b/,
  ],
  ['Padaria', /^(pao|paes|broa|croissant|baguete|bolo)\b/],
  [
    'Laticínios e ovos',
    /^(leite|iogurte|queijo|manteiga|ovos?|natas|kefir|requeijao)/,
  ],
  ['Bebidas', /^(agua|sumo|vinho|cerveja|refrigerante|nectar)/],
  [
    'Mercearia',
    /^(azeite|oleo|arroz|massa|sal\b|acucar|feijao|grao|atum|bolacha|chocolate|aveia|flocos|cafe|cha\b|esparguete|farinha|mel\b|cereais|milho|lentilha|penne|creme de avela|bombom|bombons|mon cheri|compota|snack)/,
  ],
  [
    'Higiene e limpeza',
    /detergente|papel|sabonete|gel de banho|champo|lixivia|dentifrico|pasta de dentes/,
  ],
];
export function aisle(item: Item) {
  return (
    aisles.find(([, pattern]) => pattern.test(normalize(item.name)))?.[0] ??
    'Outros'
  );
}
export function sortShopping(items: Item[]) {
  return [...items].sort(
    (a, b) =>
      aisle(a).localeCompare(aisle(b), 'pt') ||
      a.name.localeCompare(b.name, 'pt'),
  );
}
