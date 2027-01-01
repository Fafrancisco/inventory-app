import type { Item } from './domain';
import type { ProductStock } from './product-stock';

export type StockAdjustmentPlan =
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
): StockAdjustmentPlan {
  if (
    !Number.isFinite(amount) ||
    !Number.isFinite(item.quantity) ||
    amount <= 0 ||
    amount > item.quantity
  )
    return { kind: 'refresh' };
  if (item.unit !== 'un') return { kind: 'generic' };
  if (!validProducts(item, products)) return { kind: 'refresh' };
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

function validProducts(item: Item, products: ProductStock[]): boolean {
  return (
    products.every(
      (p) =>
        p.itemId === item.id &&
        !!p.barcode &&
        Number.isSafeInteger(p.count) &&
        p.count >= 0,
    ) &&
    new Set(products.map((p) => p.barcode)).size === products.length
  );
}

/** Restock an empty article using its existing barcode associations, even at zero. */
export function planStockAddition(
  item: Item,
  products: ProductStock[],
  amount: number,
): StockAdjustmentPlan {
  if (
    !Number.isFinite(amount) ||
    !Number.isFinite(item.quantity) ||
    item.quantity < 0 ||
    amount <= 0 ||
    item.quantity + amount > 999999999.999
  )
    return { kind: 'refresh' };
  if (item.unit !== 'un' || item.quantity !== 0) return { kind: 'generic' };
  if (!validProducts(item, products) || products.some((p) => p.count !== 0))
    return { kind: 'refresh' };
  // Only whole packages can be attributed to a barcode.
  if (!Number.isSafeInteger(amount) || !products.length)
    return { kind: 'generic' };
  if (products.length === 1) return { kind: 'product', product: products[0] };
  return { kind: 'choose', products };
}
