/** Domain types for identifying products separately from household inventory. */
export type CommercialProduct = {
  barcode: string;
  name: string;
  brand?: string;
  packageSize?: { amount: number; unit: 'g' | 'kg' | 'ml' | 'l' };
};
export type Article = {
  id: string;
  name: string;
  category?: string;
  icon?: string;
};
export type HouseholdProduct = {
  product: CommercialProduct;
  articleId: string;
  packages: number;
  expiry?: string;
};
export type StockSummary = {
  articleId: string;
  packages: number;
  weightGrams: number | null;
  volumeMl: number | null;
  unknownSizePackages: number;
};

/** Only explicitly associated products are grouped. Sizes of different dimensions are kept separate. */
export function summarizeStock(
  articleId: string,
  rows: readonly HouseholdProduct[],
): StockSummary {
  let packages = 0,
    grams = 0,
    ml = 0,
    unknown = 0;
  let hasWeight = false,
    hasVolume = false;
  for (const row of rows) {
    if (row.articleId !== articleId) continue;
    if (!Number.isSafeInteger(row.packages) || row.packages < 0)
      throw new Error('Invalid package count');
    const size = row.product.packageSize;
    if (size && (!Number.isFinite(size.amount) || size.amount <= 0))
      throw new Error('Invalid package size');
    packages += row.packages;
    if (!Number.isSafeInteger(packages))
      throw new Error('Package count exceeds limit');
    if (!size) unknown += row.packages;
    else if (size.unit === 'g' || size.unit === 'kg') {
      grams += row.packages * size.amount * (size.unit === 'kg' ? 1000 : 1);
      hasWeight = true;
    } else {
      ml += row.packages * size.amount * (size.unit === 'l' ? 1000 : 1);
      hasVolume = true;
    }
  }
  return {
    articleId,
    packages,
    weightGrams: hasWeight ? grams : null,
    volumeMl: hasVolume ? ml : null,
    unknownSizePackages: unknown,
  };
}
