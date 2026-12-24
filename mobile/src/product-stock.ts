/** A barcode association and the number of unopened packages attributed to it. */
export type ProductStock = {
  barcode: string;
  name: string;
  brand: string;
  size: string;
  itemId: string;
  count: number;
};
