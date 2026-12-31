import type { Item } from './domain';

function key(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s-]+/g, ' ')
    .trim();
}

// Only remove packaging and brands at the edges. Keep variety, flavour,
// dietary qualifiers and percentages as part of the article identity.
function articleName(name: string, brand = '') {
  const size =
    /(?:\d+\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(?:kg|g|ml|cl|l|unidades|un)\b/gi;
  const brands = [
    ...brand.split(/[,;]/),
    'Continente',
    'Auchan',
    'Lidl',
    'Pingo Doce',
    'Mercadona',
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  let value = name
    .trim()
    .replace(/\(([^()]*)\)/g, (original, contents: string) =>
      new RegExp('^' + size.source + '$', 'i').test(contents.trim())
        ? ''
        : original,
    )
    .trim();
  let before;
  do {
    before = value;
    value = value
      .replace(/^[\s,|–—-]+|[\s,|–—-]+$/g, '')
      .replace(
        new RegExp('^' + size.source + '|\\b' + size.source + '$', 'i'),
        '',
      )
      .trim();
    for (const label of brands) {
      const escaped = label.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
      value = value
        .replace(
          new RegExp(
            '^' +
              escaped +
              '(?=[\\s,|–—-]|$)|(?:^|[\\s,|–—-])(?:(?:do|da) )?' +
              escaped +
              '$',
            'i',
          ),
          '',
        )
        .trim();
    }
  } while (before !== value);
  value = value.replace(/^(?:de |d[eoa]s )/i, '').replace(/\s+/g, ' ');
  if (!/[a-z]/.test(key(value)) || value.length > 150) return '';
  return value[0].toUpperCase() + value.slice(1).toLowerCase();
}

type Label = {
  name: string;
  brand: string;
  genericName?: string;
  categoryNames?: string[];
};
export type Association = Label & { itemId: string };

// Whole labels only: an unknown qualifier may be a different variety or diet.
const equivalents: Record<string, string[]> = {
  'Arroz agulha': [
    'arroz agulha extra longo',
    'arroz extra longo agulha',
    'arroz agulha extra',
    'arroz extra agulha',
    'arroz longo tipo agulha',
    'arroz tipo agulha',
    'arroz longo agulha',
    'arroz agulha longo',
    'arroz branco agulha',
  ],
  'Arroz carolino': [
    'arroz carolino extra',
    'arroz extra carolino',
    'arroz tipo carolino',
    'arroz branco carolino',
  ],
  'Arroz basmati': ['arroz tipo basmati', 'basmati rice'],
  Esparguete: ['spaghetti', 'massa esparguete', 'massa spaghetti'],
  'Esparguete integral': ['spaghetti integral', 'massa esparguete integral'],
  'Feijão preto cozido': ['feijão cozido preto'],
  'Grão-de-bico': ['grão de bico', 'chickpeas'],
  'Grão-de-bico cozido': ['grão cozido', 'grão cozido de bico'],
  'Atum em azeite': ['atum em azeite de oliva'],
  'Atum ao natural': ['atum natural', 'atum em água'],
  'Água mineral natural': [
    'água mineral natural sem gás',
    'água mineral sem gás',
    'água mineral natural não gaseificada',
  ],
  'Água com gás': ['água gaseificada', 'água gasosa'],
  'Açúcar branco': ['açúcar branco refinado', 'açúcar refinado branco'],
  'Azeite virgem extra': ['azeite extra virgem'],
  'Flocos de aveia': ['aveia em flocos'],
  'Iogurte natural': ['iogurte natural simples'],
  'Leite sem lactose': ['leite isento de lactose'],
  'Bebida de aveia': ['bebida vegetal de aveia', 'oat drink'],
  'Bebida de soja': ['bebida vegetal de soja', 'soya drink', 'soy drink'],
  'Iogurte grego natural': ['iogurte natural grego', 'plain greek yogurt'],
  'Queijo flamengo fatiado': [
    'queijo flamengo em fatias',
    'queijo flamengo fatias',
  ],
  'Manteiga com sal': ['manteiga salgada', 'salted butter'],
  'Manteiga sem sal': ['manteiga sem adição de sal', 'unsalted butter'],
  'Feijão encarnado cozido': [
    'feijão cozido encarnado',
    'feijão vermelho cozido',
  ],
  'Feijão branco cozido': ['feijão cozido branco'],
  'Polpa de tomate': ['tomate em polpa'],
  'Tomate triturado': ['tomate pelado triturado', 'tomates triturados'],
  'Massa penne': ['penne', 'penne rigate', 'massa penne rigate'],
  'Arroz integral': ['brown rice', 'arroz integral simples'],
  'Arroz jasmim': ['jasmine rice', 'arroz jasmine'],
  'Farinha de trigo sem fermento': ['farinha sem fermento de trigo'],
  'Açúcar amarelo': ['açúcar de cana amarelo'],
  'Café moído': ['café torrado moído', 'café moído torrado'],
  'Pão de forma integral': ['pão integral de forma'],
  'Tomate pelado': ['tomates pelados'],
};
const aliases = new Map<string, string>();
for (const [name, variants] of Object.entries(equivalents)) {
  for (const variant of [name, ...variants]) aliases.set(key(variant), name);
}

const milkTypes = new Map([
  ['meio gordo', 'meio-gordo'],
  ['semidesnatado', 'meio-gordo'],
  ['magro', 'magro'],
  ['desnatado', 'magro'],
  ['gordo', 'gordo'],
  ['integral', 'gordo'],
]);

function canonical(label: Label) {
  const name = articleName(label.name, label.brand);
  const normalized = key(name);
  if (normalized.startsWith('leite ')) {
    const milk = normalized
      .replace(/\s+uht\b/g, '')
      .replace(/ sem lactose\b/, '');
    const fat = milkTypes.get(milk.slice(6));
    if (fat)
      return (
        'Leite ' +
        fat +
        (normalized.includes('sem lactose') ? ' sem lactose' : '')
      );
  }
  return aliases.get(normalized) ?? name;
}

// Only use specific food categories when there is no usable label.
const categories = new Map([
  ['en:basmati-rices', 'Arroz basmati'],
  ['pt:arroz-agulha', 'Arroz agulha'],
  ['pt:arroz-carolino', 'Arroz carolino'],
  ['en:spaghetti', 'Esparguete'],
  ['en:semi-skimmed-milks', 'Leite meio-gordo'],
  ['en:whole-milks', 'Leite gordo'],
  ['en:skimmed-milks', 'Leite magro'],
  ['en:plain-yogurts', 'Iogurte natural'],
  ['en:extra-virgin-olive-oils', 'Azeite virgem extra'],
  ['en:rolled-oats', 'Flocos de aveia'],
  ['en:still-mineral-waters', 'Água mineral natural'],
  ['en:carbonated-waters', 'Água com gás'],
  ['en:chickpeas', 'Grão-de-bico'],
  ['en:black-beans', 'Feijão preto'],
]);

const broadNames = new Set([
  'arroz',
  'leite',
  'atum',
  'iogurte',
  'azeite',
  'agua',
  'massa',
]);
const placeholders = new Set([
  'produto',
  'produto sem nome',
  'desconhecido',
  'unknown',
  'n/a',
]);

export function inferName(product: Label) {
  const name = canonical(product);
  const generic = canonical({
    name: product.genericName ?? '',
    brand: product.brand,
  });
  const matches = new Set(
    product.categoryNames?.map((tag) => categories.get(tag)).filter(Boolean),
  );
  const category = matches.size === 1 ? ([...matches][0] ?? '') : '';
  const usable = [name, generic, category].filter(
    (label) => label && !placeholders.has(key(label)),
  );
  const first = usable[0] ?? '';
  if (broadNames.has(key(first))) {
    return (
      usable.find((label) => key(label).startsWith(key(first) + ' ')) ?? first
    );
  }
  return first;
}

export function buildCatalogue(items: Item[], history: Association[]) {
  const active = new Map(
    items.filter((i) => i.unit === 'un').map((i) => [i.id, i]),
  );
  const candidates = new Map<string, Set<string>>();
  const learned = new Map<string, Item | null>();
  const named = new Map<string, Item | null>();
  function index(map: Map<string, Item | null>, name: string, item: Item) {
    if (!name) return;
    const id = key(name);
    if (!candidates.has(id)) candidates.set(id, new Set());
    candidates.get(id)?.add(item.id);
    // Multiple barcodes may support one choice. Conflicting choices require confirmation.
    map.set(id, map.has(id) && map.get(id)?.id !== item.id ? null : item);
  }
  for (const item of active.values())
    index(named, canonical({ name: item.name, brand: '' }), item);
  for (const row of history) {
    const item = active.get(row.itemId);
    if (item) index(learned, canonical(row), item);
  }
  return (product: Label) => {
    const name = inferName(product);
    if (!name) return null;
    // A prior explicit association also wins if the catalogue later gains a generic label.
    const original = key(canonical(product));
    const id =
      learned.has(original) &&
      !broadNames.has(original) &&
      !placeholders.has(original)
        ? original
        : key(name);
    const confirmed = learned.has(id);
    const item = (confirmed ? learned : named).get(id);
    return {
      name,
      item,
      confirmed,
      ambiguous: item === null,
      candidates: candidates.get(id),
    };
  };
}
