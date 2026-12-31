import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { supabase } from './auth';
import { isDefinitiveFirstRejection } from './command-result';
import { planned, type Action } from './workflows';
import { photoBarcodes, type Item } from './domain';
import { apiOrigin } from './api-url';

const pendingKey = 'inventory-pending-command-v1';
type Kind =
  | 'create_household'
  | 'create_inventory_item'
  | 'adjust_inventory'
  | 'manage_inventory_item'
  | 'add_scanned_product'
  | 'create_scanned_item'
  | 'adjust_product_stock'
  | 'restore_scanned_item';
type Command = { kind: Kind; args: Record<string, unknown>; userId: string };
let busy = false;
async function fetchWithTimeout(
  url: string,
  options: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
function client() {
  if (!supabase) throw new Error('Configura o Supabase de desenvolvimento.');
  return supabase;
}
function checked<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
export async function households() {
  return (
    checked(
      await client().from('households').select('id,name').order('name'),
    ) ?? []
  );
}
export async function workflow(household: string, action: Action) {
  const { error } = await client().rpc('household_action', {
    p_household: household,
    p_action: action,
    p_request_id: Crypto.randomUUID(),
  });
  if (error)
    throw Error(
      error.code === '23505'
        ? 'Este artigo já está na lista.'
        : 'Não foi possível confirmar a alteração. Atualiza a lista antes de repetir.',
    );
}
export async function savedLocations(household: string) {
  return (
    checked(
      await client()
        .from('household_locations')
        .select('name')
        .eq('household_id', household)
        .order('name'),
    ) ?? []
  ).map((r) => r.name as string);
}
export async function addLocation(household: string, name: string) {
  const { error } = await client()
    .from('household_locations')
    .insert({ household_id: household, name });
  if (error)
    throw Error(
      error.code === '23505'
        ? 'O local já existe.'
        : 'Não foi possível guardar o local.',
    );
}
export async function inventory(household: string): Promise<Item[]> {
  const [items, requests] = await Promise.all([
    inventoryRows(household),
    client()
      .from('shopping_requests')
      .select('id,name,location')
      .eq('household_id', household),
  ]);
  return [...items, ...(checked(requests) ?? []).map(planned)];
}
async function inventoryRows(household: string): Promise<Item[]> {
  return (
    checked(
      await client()
        .from('inventory_items')
        .select(
          'id,name,quantity,minimum,unit,location,archived_at,household_products(barcode,quantity)',
        )
        .eq('household_id', household)
        .order('name'),
    ) ?? []
  ).map(({ household_products, ...item }) => ({
    ...item,
    barcodes: photoBarcodes(household_products ?? []),
  }));
}
export async function associations(household: string, signal: AbortSignal) {
  const rows: import('./article-match').Association[] = [];
  const pageSize = 250;
  for (;;) {
    const page =
      checked(
        await client()
          .from('household_products')
          .select('name,brand,itemId:item_id')
          .eq('household_id', household)
          .order('barcode')
          .range(rows.length, rows.length + pageSize - 1)
          .abortSignal(signal),
      ) ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
export async function scannedProduct(household: string, barcode: string) {
  const row = checked(
    await client()
      .from('household_products')
      .select('barcode,name,brand,package_label,item_id')
      .eq('household_id', household)
      .eq('barcode', barcode)
      .maybeSingle(),
  );
  if (!row) return null;
  const article = checked(
    await client()
      .from('inventory_items')
      .select('name,archived_at')
      .eq('household_id', household)
      .eq('id', row.item_id)
      .maybeSingle(),
  );
  if (!article)
    throw new Error('Não foi possível carregar o artigo associado.');
  return {
    barcode: row.barcode,
    name: row.name,
    brand: row.brand,
    size: row.package_label,
    itemId: row.item_id,
    archived: !!article.archived_at,
    articleName: article.name,
  };
}
export async function productsForHouseholdItem(
  household: string,
  itemId: string,
) {
  const rows =
    checked(
      await client()
        .from('household_products')
        .select('barcode,name,brand,package_label,item_id,quantity')
        .eq('household_id', household)
        .eq('item_id', itemId)
        .order('name'),
    ) ?? [];
  return rows.map((row) => ({
    barcode: row.barcode,
    name: row.name,
    brand: row.brand,
    size: row.package_label,
    itemId: row.item_id,
    count: Number(row.quantity),
  }));
}
export async function members(
  household: string,
): Promise<{ user_id: string; display_name: string }[]> {
  return (
    checked(
      await client().rpc('inventory_member_names', { p_household: household }),
    ) ?? []
  );
}
export async function removeMember(household: string, user: string) {
  checked(
    await client().rpc('remove_inventory_member', {
      p_household: household,
      p_user: user,
    }),
  );
}
export async function invite(household: string) {
  return checked(
    await client().rpc('create_inventory_invite', { p_household: household }),
  ) as string;
}
export async function accept(token: string) {
  return checked(
    await client().rpc('accept_inventory_invite', { p_token: token.trim() }),
  ) as string;
}
export async function pending(): Promise<Command | null> {
  const value = await SecureStore.getItemAsync(pendingKey);
  return value ? (JSON.parse(value) as Command) : null;
}
export async function command(
  kind: Kind,
  args: Record<string, unknown>,
  retry = false,
) {
  if (busy) throw new Error('Aguarda pela operação em curso.');
  busy = true;
  try {
    const previous = await pending();
    if (previous && !retry)
      throw new Error(
        'Existe uma operação por confirmar. Tenta novamente primeiro.',
      );
    const { data, error } = await client().auth.getSession();
    if (error || !data.session) throw new Error('Inicia sessão novamente.');
    const current: Command | null = retry
      ? previous
      : {
          kind,
          args: { ...args, p_request_id: Crypto.randomUUID() },
          userId: data.session.user.id,
        };
    if (!current || current.userId !== data.session.user.id)
      throw new Error('Inicia sessão com a conta que começou a operação.');
    const origin = apiOrigin(process.env.EXPO_PUBLIC_API_URL);
    await SecureStore.setItemAsync(pendingKey, JSON.stringify(current));
    let response: Response;
    try {
      response = await fetchWithTimeout(`${origin}/api/inventory-command`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({ kind: current.kind, args: current.args }),
      });
    } catch {
      throw new Error(
        'Não foi possível confirmar a operação. Verifica a ligação e tenta novamente.',
      );
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      if (
        !retry &&
        response.status === 422 &&
        isDefinitiveFirstRejection(false, result?.code)
      ) {
        await SecureStore.deleteItemAsync(pendingKey);
        throw new Error(
          kind === 'adjust_inventory'
            ? 'Não foi possível ajustar o stock. Toca no nome do artigo para escolher o produto consumido, ou atualiza os dados.'
            : 'Operação recusada. Atualiza os dados e verifica os valores.',
        );
      }
      throw new Error(
        'Não foi possível confirmar a operação. Verifica a ligação e tenta novamente.',
      );
    }
    if (!result || typeof result !== 'object' || !('result' in result))
      throw new Error(
        'Resposta inesperada. Confirma a operação antes de continuar.',
      );
    await SecureStore.deleteItemAsync(pendingKey);
    return result?.result;
  } finally {
    busy = false;
  }
}

/** Ask the server to resolve the original request before clearing it locally. */
export async function resolvePending(): Promise<'applied' | 'cancelled'> {
  if (busy) throw new Error('Aguarda pela operação em curso.');
  busy = true;
  try {
    const current = await pending();
    const { data, error } = await client().auth.getSession();
    if (
      error ||
      !data.session ||
      !current ||
      current.userId !== data.session.user.id
    )
      throw new Error('Inicia sessão com a conta que começou a operação.');
    const requestId = current.args.p_request_id;
    const household =
      current.kind === 'create_household' ? null : current.args.p_household;
    if (
      typeof requestId !== 'string' ||
      (household !== null && typeof household !== 'string')
    )
      throw new Error('Operação pendente inválida.');
    const response = await fetchWithTimeout(
      `${apiOrigin(process.env.EXPO_PUBLIC_API_URL)}/api/inventory-command`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({
          kind: 'resolve_pending_command',
          args: {
            p_request_id: requestId,
            p_household: household,
            p_kind: current.kind,
          },
        }),
      },
    );
    const result = await response.json().catch(() => null);
    if (!response.ok || !['applied', 'cancelled'].includes(result?.result))
      throw new Error(
        'Não foi possível confirmar o estado. Verifica a ligação e tenta novamente.',
      );
    await SecureStore.deleteItemAsync(pendingKey);
    return result.result;
  } finally {
    busy = false;
  }
}
