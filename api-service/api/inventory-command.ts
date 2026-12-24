import type { IncomingMessage, ServerResponse } from 'node:http';
import { POST } from '../lib/command';

// Vercel may parse JSON before invoking a Node function.
export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.statusCode = 405; res.end(); return; }
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) if (value) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? null);
  const response = await POST(new Request('https://api.invalid/api/inventory-command', { method:'POST', headers, body }));
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(await response.text());
}
