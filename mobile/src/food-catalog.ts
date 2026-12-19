export type FoodProduct = {
  barcode: string;
  name: string;
  brand: string;
  quantity: string;
};
export type FoodLookup =
  { status: 'found'; product: FoodProduct } | { status: 'not-found' };

/** A barcode is kept as text, preserving its leading zeroes. */
export async function lookupFood(
  barcode: string,
  signal?: AbortSignal,
): Promise<FoodLookup> {
  if (!/^\d{8,14}$/.test(barcode))
    throw new Error('Código de barras inválido.');
  const url = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,quantity`;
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
    const text = (value: unknown) =>
      typeof value === 'string' ? value.trim().slice(0, 200) : '';
    return {
      status: 'found',
      product: {
        barcode,
        name: text(result.product.product_name),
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
