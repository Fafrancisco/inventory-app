export type Item = {
  id: string;
  name: string;
  quantity: number;
  minimum: number;
  unit: string;
  location: string;
  manual_shopping?: boolean;
};
export const needsRestocking = (item: Item) => item.quantity <= item.minimum;
export const needsShopping = (item: Item) =>
  !!item.manual_shopping || needsRestocking(item);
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

