import type { Item } from './domain';
import type { ProductStock } from './product-stock';

export type ConsumptionPlan =
  | { kind: 'generic' }
  | { kind: 'product'; product: ProductStock }
  | { kind: 'choose'; products: ProductStock[] }
  | { kind: 'detail' }
  | { kind: 'refresh' };

/** Never reduce the total below the stock attributed to identified packages. */
export function planStockConsumption(
  item: Item,
  products: ProductStock[],
  amount: number,
): ConsumptionPlan {
  if (
    !Number.isFinite(amount) ||
    !Number.isFinite(item.quantity) ||
    amount <= 0 ||
    amount > item.quantity
  )
    return { kind: 'refresh' };
  if (item.unit !== 'un') return { kind: 'generic' };
  if (
    products.some(
      (p) => p.itemId !== item.id || !Number.isSafeInteger(p.count) || p.count < 0,
    ) ||
    new Set(products.map((p) => p.barcode)).size !== products.length
  )
    return { kind: 'refresh' };
  const known = products.reduce((sum, p) => sum + p.count, 0);
  const unknown = Math.round((item.quantity - known) * 1000) / 1000;
  if (unknown < 0) return { kind: 'refresh' };
  if (unknown >= amount) return { kind: 'generic' };
  if (!Number.isInteger(amount)) return { kind: 'detail' };
  const positive = products.filter((p) => p.count > 0);
  const eligible = positive.filter((p) => p.count >= amount);
  if (!eligible.length) return { kind: 'detail' };
  if (positive.length === 1) return { kind: 'product', product: eligible[0] };
  return { kind: 'choose', products: eligible };
}
