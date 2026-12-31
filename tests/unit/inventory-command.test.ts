import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/inventory-command/route';
const env = process.env;
afterEach(() => {
  vi.unstubAllGlobals();
  process.env = env;
});
describe('inventory command API', () => {
  it('recusa pedidos sem sessão', async () => {
    process.env = {
      ...env,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'public',
    };
    const r = await POST(
      new Request('https://app.example/api/inventory-command', {
        method: 'POST',
      }),
    );
    expect(r.status).toBe(401);
  });
  it('valida o pedido antes de chamar serviços externos', async () => {
    process.env = {
      ...env,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'public',
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await POST(
      new Request('https://app.example/api/inventory-command', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ kind: 'unknown', args: {} }),
      }),
    );
    expect(r.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('valida a identidade e transmite a operação com o token do utilizador', async () => {
    process.env = {
      ...env,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'public',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(
        new Response('"done"', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const r = await POST(
      new Request('https://app.example/api/inventory-command', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({
          kind: 'create_household',
          args: {
            p_name: 'Casa',
            p_request_id: '00000000-0000-0000-0000-000000000001',
          },
        }),
      }),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ result: 'done' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe(
      'Bearer token',
    );
  });
  it('valida o artigo e encaminha ajustes de produto', async () => {
    process.env = {
      ...env,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'public',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('"done"', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const args = {
      p_household: '00000000-0000-0000-0000-000000000001',
      p_item: '00000000-0000-0000-0000-000000000002',
      p_barcode: '0123456789012',
      p_delta: -1,
      p_request_id: '00000000-0000-0000-0000-000000000003',
    };
    const send = (a: object) =>
      POST(
        new Request('https://app.example/api/inventory-command', {
          method: 'POST',
          headers: { Authorization: 'Bearer token' },
          body: JSON.stringify({ kind: 'adjust_product_stock', args: a }),
        }),
      );
    expect((await send({ ...args, p_item: 'invalid' })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await send(args)).status).toBe(200);
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      '/rest/v1/rpc/adjust_product_stock',
    );
  });
  it('aceita resolver uma casa pendente sem identificador de casa', async () => {
    process.env = {
      ...env,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'public',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('"cancelled"', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const args = {
      p_request_id: '00000000-0000-0000-0000-000000000001',
      p_household: null,
      p_kind: 'create_household',
    };
    const r = await POST(
      new Request('https://app.example/api/inventory-command', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ kind: 'resolve_pending_command', args }),
      }),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ result: 'cancelled' });
  });
});


it('valida e encaminha pedidos manuais de compras', async () => {
  process.env = { ...env, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'public' };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    .mockResolvedValueOnce(new Response('"done"', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  const args = {
    p_household: '00000000-0000-0000-0000-000000000001',
    p_item: '00000000-0000-0000-0000-000000000002',
    p_selected: true,
    p_delta: 0,
    p_request_id: '00000000-0000-0000-0000-000000000003',
  };
  const send = (a: object) => POST(new Request('https://app.example/api/inventory-command', {
    method: 'POST', headers: { Authorization: 'Bearer token' },
    body: JSON.stringify({ kind: 'set_shopping_item', args: a }),
  }));
  expect((await send({ ...args, p_selected: 'true' })).status).toBe(400);
  expect((await send({ ...args, p_delta: 1 })).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
  expect((await send(args)).status).toBe(200);
  expect(String(fetchMock.mock.calls[1][0])).toContain('/rest/v1/rpc/set_shopping_item');
});

it('aceita a localização opcional da criação por scanner nas versões sincronizadas', async () => {
  process.env = { ...env, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'public' };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    .mockResolvedValueOnce(new Response('"done"', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  const args = {
    p_household: '00000000-0000-0000-0000-000000000001',
    p_request_id: '00000000-0000-0000-0000-000000000003',
    p_article_name: 'Leite', p_barcode: '0123456789012', p_name: 'Leite', p_brand: 'Marca', p_package_label: '1 l', p_location: 'Frigorífico',
  };
  const result = await POST(new Request('https://app.example/api/inventory-command', {
    method: 'POST', headers: { Authorization: 'Bearer token' },
    body: JSON.stringify({ kind: 'create_scanned_item', args }),
  }));
  expect(result.status).toBe(200);
  expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual(args);
});
