export type FoodProduct = {
  barcode: string;
  name: string;
  brand: string;
  quantity: string;
  photo?: string;
  genericName?: string;
  categoryNames?: string[];
};
// Confirmed on the package, used only if the public record lacks identification.
export const verifiedLabels = new Map([
  [
    '5604172000896',
    {
      genericName: 'Água mineral natural',
      brand: 'Monchique',
      quantity: '720 ml',
    },
  ],
]);

export type FoodLookup =
  { status: 'found'; product: FoodProduct } | { status: 'not-found' };

/** A barcode is kept as text, preserving its leading zeroes. */
export async function lookupFood(
  barcode: string,
  signal?: AbortSignal,
): Promise<FoodLookup> {
  if (!/^\d{8,14}$/.test(barcode))
    throw new Error('Código de barras inválido.');
  const url = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,product_name_pt,generic_name_pt,generic_name,categories_tags,brands,quantity,nutriscore_grade,nova_group,additives_n,labels_tags,nutriments,nutrient_levels,ingredients_text_pt,ingredients_text,additives_tags,image_front_small_url,image_front_thumb_url,image_small_url`;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(cancel, 10000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'AMinhaCasa/1.0 (https://github.com/Fafrancisco/inventory-app)',
      },
    });
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok)
      throw new Error(
        'Não foi possível consultar o catálogo. Tenta novamente.',
      );
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object' || !('status' in data))
      throw new Error('Resposta inválida do catálogo.');
    const result = data as {
      status: unknown;
      product?: Record<string, unknown>;
    };
    if (result.status === 0) return { status: 'not-found' };
    if (
      result.status !== 1 ||
      !result.product ||
      typeof result.product !== 'object'
    )
      throw new Error('Resposta inválida do catálogo.');
    const info = result.product;
    const grade = String(info.nutriscore_grade).toUpperCase();
    const nova = Number(info.nova_group);
    const count = info.additives_n;
    const rating = {
      ...nutrition(info),
      grade: /^[A-E]$/.test(grade) ? grade : null,
      nova: [1, 2, 3, 4].includes(nova) ? nova : null,
      additives:
        typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
          ? count
          : null,
      organic:
        Array.isArray(info.labels_tags) &&
        info.labels_tags.includes('en:organic'),
    };
    if (ratings.size >= 300) ratings.delete(ratings.keys().next().value!);
    ratings.set(barcode, { rating, expires: Date.now() + 3600000 });
    const text = (value: unknown) =>
      typeof value === 'string' ? value.trim().slice(0, 200) : '';
    const genericName = text(info.generic_name_pt) || text(info.generic_name);
    const categoryNames = Array.isArray(info.categories_tags)
      ? info.categories_tags.map(text).filter(Boolean)
      : [];
    return {
      status: 'found',
      product: {
        barcode,
        name: text(info.product_name_pt) || text(info.product_name),
        ...(rating.photo ? { photo: rating.photo } : {}),
        ...(genericName ? { genericName } : {}),
        ...(categoryNames.length ? { categoryNames } : {}),
        brand: text(result.product.brands),
        quantity: text(result.product.quantity),
      },
    };
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted)
      throw new Error(
        'O catálogo demorou a responder. Tenta novamente ou identifica o produto manualmente.',
      );
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export type Rating = ReturnType<typeof nutrition> & {
  grade: string | null;
  nova: number | null;
  additives: number | null;
  organic: boolean;
};
const ratings = new Map<string, { rating: Rating; expires: number }>();
let recentRequests: number[] = [];
export async function lookupRating(barcode: string, signal: AbortSignal) {
  const cached = ratings.get(barcode);
  if (cached && cached.expires > Date.now()) return cached.rating;
  // Reserve some catalogue capacity for the scanner.
  recentRequests = recentRequests.filter((time) => Date.now() - time < 60000);
  if (recentRequests.length >= 10)
    throw new Error('Tenta novamente dentro de um minuto.');
  recentRequests.push(Date.now());
  const result = await lookupFood(barcode, signal);
  return result.status === 'found'
    ? (ratings.get(barcode)?.rating ?? null)
    : null;
}

const nutrients = [
  ['energy-kcal', 'Energia', 'kcal'],
  ['fat', 'Gordura', 'g'],
  ['saturated-fat', 'Gordura saturada', 'g'],
  ['carbohydrates', 'Hidratos de carbono', 'g'],
  ['sugars', 'Açúcares', 'g'],
  ['fiber', 'Fibra', 'g'],
  ['proteins', 'Proteína', 'g'],
  ['salt', 'Sal', 'g'],
] as const;

export function nutrition(info: Record<string, unknown>) {
  const values = info.nutriments as Record<string, unknown> | undefined;
  const levels = info.nutrient_levels as Record<string, unknown> | undefined;
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : '';
  const photo =
    [
      info.image_front_small_url,
      info.image_front_thumb_url,
      info.image_small_url,
    ]
      .map(text)
      .find((url) => url.startsWith('https://images.openfoodfacts.org/')) ?? '';
  const ingredients =
    text(info.ingredients_text_pt) || text(info.ingredients_text);
  const codes = Array.isArray(info.additives_tags)
    ? info.additives_tags
        .map(text)
        .filter((tag) => /^en:e\d+[a-z0-9-]*$/i.test(tag))
        .map((tag) => tag.slice(3).toUpperCase())
    : [];
  const rows = nutrients.map(([id, label, unit]) => {
    const v = values?.[id + '_100g'];
    const level = levels?.[id];
    const value =
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
    return {
      id,
      label,
      unit,
      value,
      level:
        level === 'low' || level === 'moderate' || level === 'high'
          ? level
          : null,
    };
  });
  return {
    rows,
    ingredients,
    codes,
    quantity: text(info.quantity),
    photo: photo.startsWith('https://images.openfoodfacts.org/') ? photo : '',
  };
}

// OFF uses the same _100g field suffix for solids and liquids.
export function basis(quantity: string) {
  const volume = /\d\s*(?:ml|cl|dl|l|litros?)\b/i.test(quantity);
  const weight = /\d\s*(?:g|kg|gr|gramas?)\b/i.test(quantity);
  return volume === weight ? null : volume ? '100 ml' : '100 g';
}

// Share the catalogue budget with details, leaving room for interactive lookups.
const missingUntil = new Map<string, number>();
const photoJobs = new Map<string, Promise<string>>();
let queue = Promise.resolve();
async function fetchListPhoto(code: string, wanted: () => boolean) {
  while (wanted()) {
    const now = Date.now();
    const cached = ratings.get(code);
    if (cached && cached.expires > now) return cached.rating.photo;
    if ((missingUntil.get(code) ?? 0) > now) return '';
    recentRequests = recentRequests.filter((time) => now - time < 60000);
    if (recentRequests.length >= 8) {
      await new Promise((resolve) =>
        setTimeout(resolve, 60001 - (now - recentRequests[0])),
      );
      continue;
    }
    recentRequests.push(now);
    try {
      const result = await lookupFood(code);
      const photo = result.status === 'found' ? result.product.photo : '';
      if (!photo) missingUntil.set(code, Date.now() + 3600000);
      return photo || '';
    } catch {
      missingUntil.set(code, Date.now() + 30000);
      return '';
    }
  }
  return '';
}

export function listPhoto(code: string, wanted: () => boolean) {
  const existing = photoJobs.get(code);
  if (existing) return existing;
  const job = queue
    .then(() => fetchListPhoto(code, wanted))
    .finally(() => photoJobs.delete(code));
  queue = job.then(
    () => {},
    () => {},
  );
  photoJobs.set(code, job);
  return job;
}
