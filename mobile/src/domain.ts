export type Item = { id: string; name: string; quantity: number; minimum: number; unit: string; location: string };
export const needsShopping = (item: Item) => item.quantity <= item.minimum;
export function quantityAfterChange(quantity: number, delta: number): number {
  return Math.max(0, Math.round((quantity + delta) * 1000) / 1000);
}
export function parseQuantity(value: string): number | null {
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(value.trim())) return null;
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) && parsed <= 999999999 ? parsed : null;
}
