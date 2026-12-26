import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

type Glyph =
  ComponentProps<typeof MaterialCommunityIcons>['name'] | 'milk-carton';
type Tone = 'blue' | 'green' | 'orange' | 'gold' | 'purple' | 'neutral';
type SymbolSpec = readonly [Glyph, Tone];

// The first recognised word wins: "leite de arroz" and "arroz de leite"
// describe different foods. This lookup never changes the inventory itself.
const groups: readonly [Glyph, Tone, string][] = [
  ['rice', 'gold', 'arroz basmati risoto risotto'],
  ['milk-carton', 'blue', 'leite leites'],
  [
    'pasta',
    'gold',
    'massa massas esparguete spaghetti penne fusilli macarrao tagliatelle',
  ],
  ['bread-slice', 'gold', 'pao paes torradas tostas'],
  ['food-croissant', 'gold', 'croissant croissants'],
  ['barley', 'gold', 'farinha farinhas aveia trigo cereais granola'],
  ['cheese', 'gold', 'queijo queijos requeijao'],
  ['egg-fried', 'gold', 'ovo ovos'],
  [
    'fish',
    'blue',
    'peixe peixes salmao pescada bacalhau atum sardinha sardinhas dourada robalo',
  ],
  ['food-drumstick', 'orange', 'frango peru'],
  ['food-steak', 'orange', 'carne vaca porco bife bifes vitela'],
  ['sausage', 'orange', 'salsicha salsichas chourico linguica'],
  ['food-apple', 'orange', 'maca macas'],
  [
    'fruit-citrus',
    'gold',
    'laranja laranjas limao limoes lima tangerina tangerinas',
  ],
  ['fruit-pear', 'green', 'pera peras'],
  ['fruit-grapes', 'purple', 'uva uvas'],
  ['fruit-pineapple', 'gold', 'ananas abacaxi'],
  ['fruit-watermelon', 'green', 'melancia'],
  ['fruit-cherries', 'orange', 'cereja cerejas'],
  ['carrot', 'orange', 'cenoura cenouras'],
  ['mushroom', 'gold', 'cogumelo cogumelos'],
  ['corn', 'gold', 'milho'],
  ['leaf', 'green', 'alface espinafres couve salsa coentros legumes salada'],
  ['peanut', 'gold', 'amendoim amendoins'],
  ['coffee', 'gold', 'cafe cafes descafeinado'],
  ['tea', 'green', 'cha chas infusao'],
  ['cup-water', 'blue', 'agua aguas'],
  ['bottle-soda', 'orange', 'sumo sumos refrigerante refrigerantes'],
  ['bottle-wine', 'green', 'vinho vinhos'],
  ['beer', 'gold', 'cerveja cervejas'],
  ['bottle-tonic', 'green', 'azeite oleo vinagre'],
  ['cookie', 'gold', 'bolacha bolachas biscoito biscoitos'],
  ['cake', 'orange', 'bolo bolos'],
  ['pizza', 'orange', 'pizza pizzas'],
  ['cup', 'blue', 'iogurte iogurtes kefir natas'],
  ['ice-cream', 'purple', 'gelado gelados sorvete'],
  ['grain', 'gold', 'grao lentilhas feijao feijoes quinoa cuscuz'],
  ['cube-outline', 'blue', 'acucar'],
  ['shaker-outline', 'neutral', 'sal pimenta canela especiarias'],
  ['chili-medium', 'orange', 'pimento pimentos malagueta paprika'],
  ['sprout', 'green', 'brocolos ervilhas espargos'],
  [
    'leaf',
    'green',
    'tomate tomates courgette pepino batata batatas cebola cebolas alho alhos',
  ],
  ['pot-steam', 'orange', 'sopa sopas caldo caldos'],
  ['fruit-citrus', 'orange', 'clementina clementinas'],
  ['food-apple', 'gold', 'banana bananas pessego pessegos'],
  ['fruit-cherries', 'purple', 'framboesas mirtilos'],
  ['candy', 'purple', 'chocolate chocolates doces gomas'],
  ['bottle-soda-classic', 'orange', 'nectar nectares cola'],
  ['toothbrush', 'blue', 'dentifrico escova'],
  ['hand-wash', 'blue', 'sabonete sabao champo'],
  ['paper-roll', 'blue', 'papel'],
  ['spray-bottle', 'blue', 'detergente detergentes lixivia limpa'],
];
const symbols = new Map<string, SymbolSpec>();
for (const [glyph, tone, words] of groups) {
  for (const word of words.split(' ')) symbols.set(word, [glyph, tone]);
}
export function itemSymbol(name: string): SymbolSpec {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  for (const word of words) {
    const symbol = symbols.get(word);
    if (symbol) return symbol;
  }
  return ['package-variant-closed', 'neutral'];
}
