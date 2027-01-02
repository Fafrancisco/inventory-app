/// <reference types="node" />

import 'fast-text-encoding';
import 'react-native-url-polyfill/auto';

import * as Crypto from 'expo-crypto';

import * as WebBrowser from 'expo-web-browser';
import { createClient } from '@supabase/supabase-js';

const url = 'https://bntauimvpstjzdroxfwg.supabase.co';
const key = 'sb_publishable_T1dFMGG_PU9OQFkjfygXhA_8dd1xZKU';
async function ensurePkceCrypto() {
  // Supabase otherwise falls back to a plain challenge or Math.random on some RN runtimes.
  if (typeof globalThis.crypto === 'undefined')
    Object.defineProperty(globalThis, 'crypto', {
      value: {},
      configurable: true,
    });
  const nativeCrypto = globalThis.crypto;
  if (typeof nativeCrypto.getRandomValues !== 'function')
    Object.defineProperty(nativeCrypto, 'getRandomValues', {
      value: Crypto.getRandomValues,
      configurable: true,
    });
  if (!nativeCrypto.subtle)
    Object.defineProperty(nativeCrypto, 'subtle', {
      value: {
        digest: (algorithm: string, bytes: BufferSource) => {
          if (algorithm !== 'SHA-256')
            throw new Error('Algoritmo não suportado.');
          return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
        },
      },
      configurable: true,
    });
  if (typeof TextEncoder === 'undefined' || typeof btoa === 'undefined')
    throw new Error(
      'A autenticação segura não está disponível neste dispositivo.',
    );
  const sample = await nativeCrypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode('abc'),
  );
  const hex = Array.from(new Uint8Array(sample), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  if (
    hex !== 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  )
    throw new Error('A verificação criptográfica falhou.');
}
import * as SecureStore from 'expo-secure-store';
import type { Data } from './merge';
const storageKey = 'house-lab-session-v2';
const storage = {
  getItem: (k: string) => SecureStore.getItemAsync(k),
  setItem: (k: string, v: string) => SecureStore.setItemAsync(k, v),
  removeItem: (k: string) => SecureStore.deleteItemAsync(k),
};
export async function hasSession() {
  return !!(await storage.getItem(storageKey));
}
function client() {
  return createClient(url, key, {
    auth: {
      flowType: 'pkce',
      autoRefreshToken: false,
      persistSession: true,
      detectSessionInUrl: false,
      storageKey,
      storage,
    },
  });
}
let active: ReturnType<typeof client> | undefined;
async function getClient() {
  await ensurePkceCrypto();
  return (active ??= client());
}
export async function logout() {
  const c = active;
  active = undefined;
  try {
    await c?.auth.signOut({ scope: 'local' });
  } finally {
    await storage.removeItem(storageKey);
    await storage.removeItem(storageKey + '-code-verifier');
  }
}
export async function signInWithGoogle() {
  const supabase = await getClient();
  const redirectTo = 'houseapp-lab://auth/callback';
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data.url) throw new Error('Não foi possível iniciar sessão.');
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') throw new Error('Início de sessão cancelado.');
  const callback = new URL(result.url);
  if (
    callback.protocol !== 'houseapp-lab:' ||
    callback.host !== 'auth' ||
    callback.pathname !== '/callback'
  )
    throw new Error('Endereço de retorno inválido.');
  const code = callback.searchParams.get('code');
  if (!code)
    throw new Error('O fornecedor não devolveu um código de autenticação.');
  const { error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
}
export async function request(expected: number | null, payload: Data | null) {
  const c = await getClient();
  const session = await c.auth.getSession();
  if (session.error && session.error.name === 'AuthRetryableFetchError')
    throw Error('network');
  if (!session.data.session) throw Error('access');
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), 15000);
  try {
    const { data, error, status } = await c
      .rpc('house_lab_sync', { expected, payload })
      .abortSignal(timer.signal);
    if (error) {
      if (status === 401 || status === 403 || error.code === '42501')
        throw Error('access');
      throw Error('sync');
    }
    if (
      !data?.uid ||
      data.uid !== session.data.session.user.id ||
      !Number.isSafeInteger(data.rev)
    )
      throw Error('access');
    return data as {
      uid: string;
      rev: number;
      body: Data | null;
      seed: Data | null;
      saved: boolean;
    };
  } finally {
    clearTimeout(timeout);
  }
}
