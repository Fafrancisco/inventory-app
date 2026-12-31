const commands = new Set([
  'create_household',
  'create_inventory_item',
  'adjust_inventory',
  'manage_inventory_item',
  'add_scanned_product',
  'create_scanned_item',
  'adjust_product_stock',
  'resolve_pending_command',
  'restore_scanned_item',
  'set_shopping_item',
]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields: Record<string, string[]> = {
  set_shopping_item: ['p_household', 'p_item', 'p_selected', 'p_delta', 'p_request_id'],
  restore_scanned_item: ['p_household', 'p_item', 'p_barcode', 'p_request_id'],
  resolve_pending_command: ['p_request_id', 'p_household', 'p_kind'],
  create_household: ['p_name', 'p_request_id'],
  create_inventory_item: [
    'p_household',
    'p_name',
    'p_quantity',
    'p_minimum',
    'p_unit',
    'p_location',
    'p_request_id',
  ],
  adjust_product_stock: [
    'p_household',
    'p_item',
    'p_barcode',
    'p_delta',
    'p_request_id',
  ],
  create_scanned_item: [
    'p_household',
    'p_article_name',
    'p_barcode',
    'p_name',
    'p_brand',
    'p_package_label',
    'p_request_id',
  ],
  add_scanned_product: [
    'p_household',
    'p_item',
    'p_barcode',
    'p_name',
    'p_brand',
    'p_package_label',
    'p_request_id',
  ],
  adjust_inventory: ['p_household', 'p_item', 'p_delta', 'p_request_id'],
  manage_inventory_item: [
    'p_household',
    'p_item',
    'p_name',
    'p_minimum',
    'p_unit',
    'p_location',
    'p_archive',
    'p_request_id',
  ],
};
export async function POST(request: Request) {
  const token = request.headers
    .get('authorization')
    ?.match(/^Bearer ([^\s]+)$/i)?.[1];
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key)
    return Response.json({ error: 'Serviço não configurado' }, { status: 503 });
  if (!token)
    return Response.json({ error: 'Sessão necessária' }, { status: 401 });
  let origin: URL;
  try {
    origin = new URL(url);
    if (
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    )
      throw Error();
  } catch {
    return Response.json({ error: 'Serviço não configurado' }, { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Pedido inválido' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return Response.json({ error: 'Pedido inválido' }, { status: 400 });
  const { kind, args } = body as { kind?: unknown; args?: unknown };
  if (
    typeof kind !== 'string' ||
    !commands.has(kind) ||
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args)
  )
    return Response.json({ error: 'Pedido inválido' }, { status: 400 });
  const input = args as Record<string, unknown>,
    allowed =
      kind === 'create_scanned_item' && Object.hasOwn(input, 'p_location')
        ? [...fields[kind], 'p_location']
        : fields[kind];
  if (
    Object.keys(input).length !== allowed.length ||
    (kind === 'set_shopping_item' &&
      (typeof input.p_selected !== 'boolean' || typeof input.p_delta !== 'number' ||
        !Number.isFinite(input.p_delta) || input.p_delta < 0 ||
        (input.p_selected && input.p_delta !== 0))) ||
    !allowed.every((k) => Object.hasOwn(input, k)) ||
    ![
      'p_request_id',
      ...(kind === 'create_household' ||
      (kind === 'resolve_pending_command' &&
        input.p_kind === 'create_household')
        ? []
        : ['p_household']),
      ...([
        'adjust_inventory',
        'manage_inventory_item',
        'add_scanned_product',
        'adjust_product_stock',
        'restore_scanned_item',
        'set_shopping_item',
      ].includes(kind)
        ? ['p_item']
        : []),
    ].every(
      (k) => typeof input[k] === 'string' && uuid.test(input[k] as string),
    )
  )
    return Response.json({ error: 'Pedido inválido' }, { status: 400 });
  try {
    const headers = { apikey: key, Authorization: `Bearer ${token}` };
    const identity = await fetch(new URL('/auth/v1/user', origin), {
      headers,
      cache: 'no-store',
      redirect: 'error',
    });
    if (identity.status === 401 || identity.status === 403)
      return Response.json({ error: 'Sessão inválida' }, { status: 401 });
    if (!identity.ok)
      return Response.json({ error: 'Serviço indisponível' }, { status: 503 });
    const response = await fetch(new URL(`/rest/v1/rpc/${kind}`, origin), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
      redirect: 'error',
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const code = typeof data?.code === 'string' ? data.code : '';
      return Response.json(
        { error: 'Não foi possível confirmar a operação.', code },
        { status: code === 'P0001' ? 422 : 503 },
      );
    }
    return Response.json({ result: data });
  } catch {
    return Response.json({ error: 'Serviço indisponível' }, { status: 503 });
  }
}

