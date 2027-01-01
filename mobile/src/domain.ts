export const DEFAULT_MINIMUM = 0;

export type Item = {
  id: string;
  name: string;
  quantity: number;
  minimum: number;
  unit: string;
  location: string;
  archived_at?: string | null;
  planned?: boolean;
  barcodes?: string[];
};
export function photoBarcodes(
  products: { barcode: string; quantity: number }[],
) {
  const available = products.filter((p) => Number(p.quantity) > 0);
  return (available.length ? available : [...products])
    .sort(
      (a, b) =>
        Number(b.quantity) - Number(a.quantity) ||
        a.barcode.localeCompare(b.barcode),
    )
    .map((p) => p.barcode);
}
export const needsShopping = (item: Item) => item.quantity <= item.minimum;
export function quantityAfterChange(quantity: number, delta: number): number {
  return Math.max(0, Math.round((quantity + delta) * 1000) / 1000);
}
export function parseQuantity(value: string): number | null {
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(value.trim())) return null;
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) && parsed <= 999999999 ? parsed : null;
}

export function searchItems(items: Item[], query: string, shopping: boolean) {
  const normalize = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const terms = normalize(query.trim()).split(/\s+/);
  return items.filter((item) => {
    if (shopping && !needsShopping(item)) return false;
    const text = normalize(item.name + ' ' + item.location);
    return terms.every((term) => text.includes(term));
  });
}

export function shoppingSuggestions(items: Item[], query: string) {
  return searchItems(
    items.filter((item) => !item.archived_at && !item.planned),
    query,
    false,
  ).sort(
    (a, b) =>
      a.name.localeCompare(b.name, 'pt') ||
      a.location.localeCompare(b.location, 'pt'),
  );
}
