import { Buffer } from 'node:buffer';
import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  sign,
  timingSafeEqual,
} from 'node:crypto';
import {
  institutions,
  bankURL,
  normalize,
  validOrigin,
} from '../src/money/ais.ts';
const day = 86400000;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const names = {
  ActivoBank: [
    'activo bank',
    'activobank',
    'banco activobank',
    'banco activo bank',
  ],
  Bankinter: ['bankinter', 'bankinter portugal'],
  'Trade Republic': [
    'trade republic',
    'trade republic bank',
    'trade republic bank gmbh',
  ],
};
const requireOK = (v, code = 'invalid') => {
  if (!v) throw Error(code);
};
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
export function authorized(req, env) {
  const auth = req.headers.get('authorization') || '';
  if (
    !/^Bearer [a-f0-9]{64}$/.test(auth) ||
    !/^[a-f0-9]{64}$/.test(env.PAIR_HASH)
  )
    return false;
  return timingSafeEqual(
    createHash('sha256').update(auth.slice(7)).digest(),
    Buffer.from(env.PAIR_HASH, 'hex'),
  );
}
function signer(env) {
  const now = Math.floor(Date.now() / 1000);
  const body =
    b64({ typ: 'JWT', alg: 'RS256', kid: env.APP_ID }) +
    '.' +
    b64({
      iss: 'enablebanking.com',
      aud: 'api.enablebanking.com',
      iat: now,
      exp: now + 180,
    });
  return (
    body +
    '.' +
    sign('RSA-SHA256', Buffer.from(body), env.PRIVATE_KEY).toString('base64url')
  );
}
// No free-form upstream method, path, credentials, or payment parameters from the client.
export function upstream(env, send = fetch) {
  let token;
  async function request(path, method = 'GET', body) {
    token ??= signer(env);
    const res = await send('https://api.enablebanking.com' + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) {
      if (method === 'DELETE' && res.status === 404) return;
      throw Error(
        res.status === 429
          ? 'quota'
          : [401, 403].includes(res.status)
            ? 'access'
            : 'provider',
      );
    }
    if (method !== 'DELETE') return res.json();
  }
  return {
    application: () => request('/application'),
    async banks() {
      const list = [];
      for (const country of ['PT', 'DE']) {
        const result = await request(
          '/aspsps?country=' + country + '&psu_type=personal&service=AIS',
        );
        for (const bank of institutions) {
          if (
            (country === 'DE' && bank !== 'Trade Republic') ||
            list.some((b) => b.bank === bank)
          )
            continue;
          const matches = result.aspsps.filter(
            (a) =>
              a.country === country &&
              a.psu_types?.includes('personal') &&
              names[bank].includes(a.name.toLowerCase().trim()),
          );
          if (matches.length === 1)
            list.push({
              bank,
              name: matches[0].name,
              country,
              max: matches[0].maximum_consent_validity,
            });
        }
      }
      return list;
    },
    start: (body) => request('/auth', 'POST', body),
    finish: (code) => request('/sessions', 'POST', { code }),
    revoke: (id) => {
      requireOK(uuid.test(id));
      return request('/sessions/' + id, 'DELETE');
    },
    async read(id, now) {
      requireOK(uuid.test(id));
      const prefix = '/accounts/' + id;
      const from = new Date(now - 29 * day).toISOString().slice(0, 10);
      const balance = await request(prefix + '/balances');
      const data = await request(
        prefix + '/transactions?date_from=' + from + '&transaction_status=BOOK',
      );
      return normalize(
        balance.balances,
        data.transactions,
        !!data.continuation_key,
      );
    },
  };
}
function vault(db, env) {
  const key = Buffer.from(env.DATA_KEY, 'hex');
  return {
    async get(k) {
      const raw = await db.get(k);
      if (!raw) return null;
      const buf = Buffer.from(raw, 'base64');
      const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
      d.setAAD(Buffer.from(k));
      d.setAuthTag(buf.subarray(12, 28));
      return JSON.parse(
        Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString(),
      );
    },
    async put(k, v) {
      const iv = randomBytes(12),
        c = createCipheriv('aes-256-gcm', key, iv);
      c.setAAD(Buffer.from(k));
      const data = Buffer.concat([
        c.update(Buffer.from(JSON.stringify(v))),
        c.final(),
      ]);
      await db.put(
        k,
        Buffer.concat([iv, c.getAuthTag(), data]).toString('base64'),
      );
    },
    drop: (k) => db.delete(k),
  };
}
export async function service(
  req,
  env,
  db,
  api = upstream(env),
  now = Date.now(),
) {
  const url = new URL(req.url);
  const origin = validOrigin(env.ORIGIN);
  requireOK(
    origin === url.origin &&
      env.MODE === 'PERSONAL_FREE_AIS' &&
      uuid.test(env.APP_ID) &&
      /^[a-f0-9]{64}$/.test(env.DATA_KEY),
    'config',
  );
  const cb = origin + '/callback';
  const store = vault(db, env);
  async function validate() {
    const a = await api.application();
    requireOK(
      a.kid === env.APP_ID &&
        a.active === true &&
        a.environment === 'PRODUCTION' &&
        Array.isArray(a.services) &&
        a.services.length === 1 &&
        a.services[0] === 'AIS' &&
        a.redirect_urls?.includes(cb),
      'config',
    );
  }
  if (req.method === 'GET' && url.pathname === '/callback') {
    const pending = await store.get('pending');
    requireOK(
      pending &&
        pending.until > now &&
        pending.state === url.searchParams.get('state'),
      'state',
    );
    await store.drop('pending');
    const code = url.searchParams.get('code');
    requireOK(code && code.length <= 2048 && !url.searchParams.has('error'));
    await validate();
    const s = await api.finish(code);
    const ids = s.accounts?.map((a) => a.uid);
    const until = Date.parse(s.access?.valid_until);
    if (
      !uuid.test(s.session_id) ||
      s.psu_type !== 'personal' ||
      s.aspsp?.name !== pending.name ||
      s.aspsp?.country !== pending.country ||
      !(until > now) ||
      !ids?.length ||
      ids.length > 8 ||
      ids.some((i) => !uuid.test(i)) ||
      new Set(ids).size !== ids.length
    ) {
      if (uuid.test(s.session_id)) await api.revoke(s.session_id);
      throw Error('session');
    }
    const bank = pending.bank;
    const per = (await store.get('limit-' + bank)) || [];
    await store.put(bank, {
      bank,
      ids,
      until,
      sid: s.session_id,
      accounts: [],
      updated: 0,
      times: per,
    });
    await expire(db, store, now);
    return { done: true };
  }
  requireOK(
    req.method === 'POST' && url.pathname === '/v1' && authorized(req, env),
    'access',
  );
  const { action, bank } = await req.json();
  const panel = async () => {
    const links = [];
    for (const name of institutions) {
      const s = await store.get(name);
      if (!s) continue;
      if (s.until <= now) {
        await store.drop(name);
        continue;
      }
      const recent = s.times.filter((t) => t > now - day);
      links.push({
        bank: name,
        until: s.until,
        count: s.ids.length,
        updated: s.updated,
        accounts: s.accounts,
        problem: s.problem,
        next: Math.max(
          (recent.at(-1) ?? 0) + 60000,
          recent.length >= 4 ? recent[0] + day : 0,
        ),
      });
    }
    return { links, supported: (await store.get('supported')) ?? [] };
  };
  if (action === 'status') return panel();
  requireOK(['catalogue', 'connect', 'refresh', 'revoke'].includes(action));
  if (action !== 'catalogue') requireOK(institutions.includes(bank));
  if (action === 'catalogue') {
    await validate();
    const supported = (await api.banks()).map((b) => b.bank);
    await store.put('supported', supported);
    return panel();
  }
  const s = await store.get(bank);
  if (action === 'connect') {
    requireOK(!s || s.until <= now, 'connected');
    await validate();
    const found = (await api.banks()).find((b) => b.bank === bank);
    requireOK(
      found && Number.isFinite(found.max) && found.max > 120,
      'unsupported',
    );
    const state = randomBytes(32).toString('hex');
    const valid_until = new Date(
      now + Math.min(90 * day, found.max * 1000 - 60000),
    ).toISOString();
    const result = await api.start({
      aspsp: { name: found.name, country: found.country },
      psu_type: 'personal',
      access: {
        valid_until,
        balances: true,
        transactions: true,
        transactions_extended_history: false,
      },
      state,
      redirect_url: cb,
      language: 'pt',
    });
    const link = bankURL(result.url);
    await store.put('pending', { ...found, state, until: now + 600000 });
    await expire(db, store, now);
    return { link };
  }
  requireOK(s && s.until > now, 'expired');
  if (action === 'revoke') {
    await api.revoke(s.sid);
    await store.drop(bank);
    return panel();
  }
  s.times = s.times.filter((t) => t > now - day);
  requireOK(
    s.times.length < 4 && now - (s.times.at(-1) ?? 0) >= 60000,
    'quota',
  );
  await validate();
  s.times.push(now);
  await store.put('limit-' + bank, s.times);
  await store.put(bank, s);
  try {
    const accounts = [];
    for (const id of s.ids) accounts.push(await api.read(id, now));
    requireOK(Buffer.byteLength(JSON.stringify(accounts)) < 80000, 'large');
    s.accounts = accounts;
    s.updated = now;
    delete s.problem;
  } catch (e) {
    s.problem = ['access', 'large', 'quota'].includes(e.message)
      ? e.message
      : 'provider';
    if (s.problem === 'access') {
      s.accounts = [];
      s.updated = 0;
    }
  }
  await store.put(bank, s);
  return panel();
}
export async function expire(db, store, now) {
  const deadlines = [];
  for (const key of ['pending', ...institutions]) {
    const x = await store.get(key);
    if (x && x.until <= now) await store.drop(key);
    else if (x) deadlines.push(x.until);
  }
  if (deadlines.length) await db.setAlarm(Math.min(...deadlines));
}
export const cleanup = (db, env) => expire(db, vault(db, env), Date.now());
