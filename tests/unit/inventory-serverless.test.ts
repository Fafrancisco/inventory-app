import { afterEach, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import handler from '@/api-service/api/inventory-command';

const original = process.env;
afterEach(() => {
  process.env = original;
  vi.unstubAllGlobals();
});
function request(
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const req = Object.assign(Readable.from([]), {
    method,
    body,
    headers,
  }) as IncomingMessage & { body?: unknown };
  const result = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body?: string) {
      this.body = body ?? '';
    },
  };
  return { req, result, res: result as unknown as ServerResponse };
}
it('rejects methods other than POST', async () => {
  const { req, res, result } = request('GET');
  await handler(req, res);
  expect(result.statusCode).toBe(405);
  expect(result.headers.allow).toBe('POST');
});
it('forwards a parsed body and bearer token to the authenticated command', async () => {
  process.env = {
    ...original,
    SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_ANON_KEY: 'public',
  };
  const upstream = vi
    .fn()
    .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    .mockResolvedValueOnce(new Response('"saved"', { status: 200 }));
  vi.stubGlobal('fetch', upstream);
  const body = {
    kind: 'create_household',
    args: {
      p_name: 'Casa',
      p_request_id: '00000000-0000-0000-0000-000000000001',
    },
  };
  const { req, res, result } = request('POST', body, {
    authorization: 'Bearer token',
    'content-type': 'application/json',
  });
  await handler(req, res);
  expect(result.statusCode).toBe(200);
  expect(JSON.parse(result.body)).toEqual({ result: 'saved' });
  expect(upstream).toHaveBeenCalledTimes(2);
});
