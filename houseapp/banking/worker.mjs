import { instructions } from './mobile.mjs';
import { authorized, service, cleanup } from './service.mjs';
const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
};
const note = (body, status = 200) =>
  new Response(body, {
    status,
    headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
  });
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/' && !url.search && !env.DATA_KEY && !env.PRIVATE_KEY) return instructions(url.origin, headers);
    if (!env.PRIVATE_KEY || !env.DATA_KEY || !env.APP_ID || !env.PAIR_HASH || env.MODE !== 'PERSONAL_FREE_AIS') return note('Indisponível', 404);
    if (url.origin !== env.ORIGIN) return note('Indisponível', 404);
    const cb = req.method === 'GET' && url.pathname === '/callback';
    if (
      !cb &&
      (req.method !== 'POST' || url.pathname !== '/v1' || !authorized(req, env))
    )
      return note('Acesso recusado', 403);
    if (!cb && Number(req.headers.get('content-length')) > 1024)
      return note('Pedido inválido', 413);
    const id = env.PERSONAL.idFromName('owner-' + env.PAIR_HASH);
    return env.PERSONAL.get(id).fetch(req);
  },
};
export class Personal {
  constructor(state, env) {
    this.db = state.storage;
    this.env = env;
    this.tail = Promise.resolve();
  }
  queue(work) {
    const done = this.tail.then(work);
    this.tail = done.catch(() => {});
    return done;
  }
  alarm() {
    return this.queue(() => cleanup(this.db, this.env));
  }
  fetch(req) {
    return this.queue(async () => {
      try {
        const answer = await service(req, this.env, this.db);
        if (answer.done)
          return note(
            'Acesso de consulta autorizado. Fecha esta página e volta a Finanças → Bancos no LAB.',
          );
        return Response.json(answer, { headers });
      } catch (e) {
        if (req.method === 'GET')
          return note(
            'Não foi possível concluir. Volta ao LAB e verifica a autorização.',
            400,
          );
        const problem = [
          'access',
          'unsupported',
          'expired',
          'large',
          'quota',
          'connected',
          'config',
        ].includes(e.message)
          ? e.message
          : 'provider';
        return Response.json({ problem }, { headers });
      }
    });
  }
}
