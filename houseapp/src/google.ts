/// <reference types="node" />

import 'fast-text-encoding';
import 'react-native-url-polyfill/auto';

import * as Crypto from 'expo-crypto';

import * as WebBrowser from 'expo-web-browser';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  createExpoAuth,
  prepareNativeCrypto,
  secureStorage,
} from '@fafrancisco/auth-expo';
import { authNamespace, scopedAuthStorage } from '@fafrancisco/auth';
import { singleFlight } from '@fafrancisco/core';
import { createWorkspaceController } from '@fafrancisco/workspace';
import { createSnapshotSync, compareRevision } from '@fafrancisco/sync';
import {
  createCommandManager,
  singleRuntimeJournal,
} from '@fafrancisco/commands';
import { validateOrigin } from '@fafrancisco/http';
import type { Data } from './merge';
const url = validateOrigin('https://bntauimvpstjzdroxfwg.supabase.co');
const key = 'sb_publishable_T1dFMGG_PU9OQFkjfygXhA_8dd1xZKU';
const identity = {
  appId: 'pt.fafrancisco.houseapp.lab',
  environment: 'staging',
  locale: 'pt-PT',
} as const;
const namespace = authNamespace(identity, url);
const storage = scopedAuthStorage(identity, url, secureStorage(SecureStore));
const previous = 'house-lab-session-v2';
const native = {
  random: (bytes: Uint8Array) => Crypto.getRandomValues(bytes),
  sha256: (bytes: Uint8Array) =>
    Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes)),
};
export async function hasSession() {
  return !!(
    (await storage.getItem(namespace)) ||
    (await SecureStore.getItemAsync(previous))
  );
}
// Run after OS unlock. Preserve the old entry until the new storage key can be read back.
async function migrate() {
  const old = await SecureStore.getItemAsync(previous);
  if (!old) return;
  if (!(await storage.getItem(namespace))) {
    await storage.setItem(namespace, old);
    if ((await storage.getItem(namespace)) !== old) throw Error('storage');
  }
  await SecureStore.deleteItemAsync(previous);
}
function connect() {
  return createExpoAuth({
    identity,
    url,
    publicKey: key,
    redirect: 'houseapp-lab://auth/callback',
    secureStore: SecureStore,
    crypto: native,
    browser: WebBrowser,
    appState: {
      get currentState() {
        return AppState.currentState ?? null;
      },
      addEventListener: (event, handler) =>
        AppState.addEventListener(event, handler),
    },
  });
}
let active: ReturnType<typeof connect> | undefined;
const start = singleFlight(async () => {
  if (active) return active;
  await prepareNativeCrypto(native);
  await migrate();
  return (active = connect());
});
export async function signInWithGoogle() {
  await (await start(namespace)).signInWithGoogle();
}
export async function logout() {
  closeHouse();
  const auth = active;
  active = undefined;
  try {
    await auth?.signOut();
  } finally {
    try {
      await auth?.dispose();
    } finally {
      await Promise.all([
        storage.removeItem(namespace),
        storage.removeItem(namespace + '-code-verifier'),
        SecureStore.deleteItemAsync(namespace + '.google.pending'),
        SecureStore.deleteItemAsync(previous),
        SecureStore.deleteItemAsync(previous + '-code-verifier'),
      ]);
    }
  }
}
type Reply = {
  uid: string;
  rev: number;
  body: Data | null;
  seed: Data | null;
  saved: boolean;
};
async function rpc(
  auth: ReturnType<typeof connect>,
  expected: number | null,
  payload: Data | null,
  signal: AbortSignal,
): Promise<Reply> {
  const c = auth.client;
  const session = await c.auth.getSession();
  if (session.error && session.error.name === 'AuthRetryableFetchError')
    throw Error('network');
  if (!session.data.session) throw Error('access');
  if (signal.aborted || active !== auth) throw Error('stale');
  const { data, error, status } = await c
    .rpc('house_lab_sync', { expected, payload })
    .abortSignal(signal);
  if (error) {
    if (status === 401 || status === 403 || error.code === '42501')
      throw Error('access');
    throw Error('sync');
  }
  if (
    !data?.uid ||
    data.uid !== session.data.session.user.id ||
    !Number.isSafeInteger(data.rev) ||
    data.rev < 1
  )
    throw Error('access');
  return data as Reply;
}
const house = 'house_lab';
let houseLease: import('@fafrancisco/workspace').WorkspaceLease | undefined;
let dispose: (() => void) | undefined;
let transport:
  ((rev: number | null, payload: Data | null) => Promise<Reply>) | undefined;
export function closeHouse() {
  houseLease = undefined;
  dispose?.();
  dispose = undefined;
  transport = undefined;
}
async function timed<T>(
  run: (signal: AbortSignal) => Promise<T>,
  parent?: AbortSignal,
) {
  const c = new AbortController();
  const stop = () => c.abort();
  const timer = setTimeout(stop, 15000);
  parent?.addEventListener('abort', stop);
  try {
    return await run(c.signal);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', stop);
  }
}
// The server resolves a single household from active membership. No caller-supplied house ID.
export async function openHouse() {
  closeHouse();
  const auth = await start(namespace);
  const initial = await timed((signal) => rpc(auth, null, null, signal));
  const account = auth.guard.bind(initial.uid);
  const controller = createWorkspaceController(identity, {
    userId: initial.uid,
    signal: account.signal,
    isCurrent: account.isCurrent,
  });
  const lease = await controller.refresh(async () => [
    { id: house, name: 'Casa LAB' },
  ]);
  if (!lease) {
    controller.dispose();
    throw Error('access');
  }
  houseLease = lease;
  let expected: number | null = null;
  const reads = createSnapshotSync<Reply>({
    lease,
    load: async (workspaceId, signal) => {
      try {
        const data = await rpc(auth, expected, null, signal);
        return { kind: 'ok', workspaceId, revision: String(data.rev), data };
      } catch (e) {
        if (e instanceof Error && e.message === 'access')
          return { kind: 'denied' };
        throw e;
      }
    },
    decode: (data) => data as Reply,
  });
  dispose = () => {
    reads.dispose();
    controller.dispose();
  };
  transport = async (rev, payload) => {
    if (!lease.isCurrent()) throw Error('access');
    let value: Reply;
    if (payload !== null) {
      // The app owns compare-and-swap mutations. Never replay a mutation through the read coordinator.
      value = await timed(
        (signal) => rpc(auth, rev, payload, signal),
        lease.signal,
      );
    } else {
      expected = rev;
      await reads.refresh();
      const state = reads.getState();
      if (state.kind === 'denied' || state.kind === 'closed')
        throw Error('access');
      if (state.kind !== 'ready') throw Error('sync');
      value = state.snapshot.data;
    }
    if (!lease.isCurrent() || value.uid !== lease.scope.userId)
      throw Error('access');
    if (
      rev !== null &&
      rev >= 0 &&
      compareRevision(String(value.rev), String(rev)) < 0
    )
      throw Error('stale');
    return value;
  };
  return initial;
}
export async function request(
  expected: number | null,
  payload: Data | null,
): Promise<Reply> {
  if (!transport) throw Error('access');
  return transport(expected, payload);
}

import type { Event as MoneyEvent, Op } from './money/book';
export function currentWorkspace() {
  return houseLease?.isCurrent() ? houseLease : undefined;
}
const journal = singleRuntimeJournal(secureStorage(SecureStore));
type ChangeSet = {
  requestId?: string;
  outcome?: string;
  recovered?: string;
  rev: number;
  saved: boolean;
  events: MoneyEvent[];
};
// The financial cursor and the lifetime of the screen are independent of inventory.
export function openLedger(uid: string) {
  const lease = houseLease,
    auth = active;
  if (!auth || !lease?.isCurrent() || lease.scope.userId !== uid)
    throw Error('access');
  let cursor = 0;
  const lifetime = new AbortController();
  const stop = () => lifetime.abort();
  lease.signal.addEventListener('abort', stop);
  async function call(
    payload: Op | null,
    signal: AbortSignal,
    requestId?: string,
  ) {
    if (
      !lease?.isCurrent() ||
      !auth ||
      active !== auth ||
      lifetime.signal.aborted
    )
      throw Error('access');
    const { data, error, status } = await auth.client
      .rpc(requestId ? 'house_lab_finance_command' : 'house_lab_finance', {
        expected: cursor,
        payload,
        ...(requestId ? { request_id: requestId } : {}),
      })
      .abortSignal(signal);
    if (
      status === 401 ||
      status === 403 ||
      error?.code === '42501' ||
      active !== auth ||
      !lease.isCurrent() ||
      lifetime.signal.aborted
    )
      throw Error('access');
    if (
      error ||
      !data ||
      data.uid !== uid ||
      !Number.isSafeInteger(data.rev) ||
      compareRevision(String(data.rev), String(cursor)) < 0 ||
      !Array.isArray(data.events) ||
      data.events.length !== data.rev - cursor ||
      data.events.some((e: MoneyEvent, i: number) => e.id !== cursor + i + 1)
    )
      throw Error('sync');
    return data as ChangeSet;
  }

  // Journal the intent ID only. A lost response must never replay a statement.
  let intent: Op | null = null,
    response: ChangeSet | undefined,
    denied = false;
  async function dispatch(
    { requestId }: { requestId: string },
    signal: AbortSignal,
  ) {
    try {
      const reply = await call(intent, signal, requestId);
      if (signal.aborted || reply.requestId !== requestId) return;
      response = reply;
      if (reply.outcome === 'applied-status')
        return { requestId, kind: 'applied', result: true };
      if (reply.outcome === 'rejected' && intent)
        return { requestId, kind: 'rejected', code: 'conflict' };
      if (
        !intent &&
        (reply.outcome === 'cancelled' || reply.outcome === 'rejected')
      )
        return { requestId, kind: 'cancelled' };
    } catch (e) {
      if (e instanceof Error && e.message === 'access') denied = true;
      throw e;
    }
  }
  const manager = createCommandManager({
    scope: lease.scope,
    session: {
      userId: uid,
      workspaceId: lease.scope.workspaceId,
      isCurrent: lease.isCurrent,
      signal: lifetime.signal,
    },
    lane: 'finance',
    journal,
    newId: () => Crypto.randomUUID(),
    contracts: {
      save: {
        v1: {
          retrySafe: false,
          validatePayload: (v) => v === null,
          validateResult: (v) => v === true,
          submit: dispatch,
          reconcile: dispatch,
        },
      },
    },
  });
  async function settle(op: Op | null) {
    denied = false;
    response = undefined;
    const pending = await manager.inspect();
    if (pending && !pending.attempts) {
      await manager.discardUnsent(pending.command.requestId);
      return 'cancelled';
    }
    if (!pending && !op) return;
    intent = pending ? null : op;
    try {
      const id =
        pending?.command.requestId ??
        (await manager.enqueue('save', 'v1', null)).command.requestId;
      const result = pending
        ? await manager.reconcile(id)
        : await manager.submit(id);
      if (result.status !== 'terminal') throw Error(denied ? 'access' : 'sync');
      await manager.acknowledge(id);
      if (pending)
        return result.entry.receipt?.kind === 'applied'
          ? 'applied'
          : 'cancelled';
    } finally {
      intent = null;
    }
  }
  const reads = createSnapshotSync<ChangeSet>({
    lease,
    load: async (workspaceId, signal) => {
      try {
        const data = await call(null, signal);
        return { kind: 'ok', workspaceId, revision: String(data.rev), data };
      } catch (e) {
        if (e instanceof Error && e.message === 'access')
          return { kind: 'denied' };
        throw e;
      }
    },
    decode: (value) => value as ChangeSet,
  });
  return {
    dispose() {
      stop();
      reads.dispose();
      lease.signal.removeEventListener('abort', stop);
    },
    preview: () => call(null, lifetime.signal),
    async run(op: Op | null) {
      if (!lease.isCurrent() || lifetime.signal.aborted) throw Error('access');
      let reply: ChangeSet;
      const recovered = await settle(op);
      if (op && !recovered) {
        if (!response) throw Error('sync');
        reply = response;
      } else {
        await reads.refresh();
        const state = reads.getState();
        if (state.kind !== 'ready')
          throw Error(
            ['closed', 'denied'].includes(state.kind) ? 'access' : 'sync',
          );
        reply = state.snapshot.data;
      }
      if (!lease.isCurrent() || lifetime.signal.aborted) throw Error('access');
      cursor = reply.rev;
      response = undefined;
      return { ...reply, recovered };
    },
  };
}

export async function givenName(uid: string) {
  const auth = active;
  if (!auth) return '';
  const user = (await auth.client.auth.getSession()).data.session?.user;
  if (!user || user.id !== uid || auth !== active) return '';
  const name = user.user_metadata?.full_name;
  return typeof name === 'string'
    ? name.trim().split(/\s+/)[0].slice(0, 18)
    : '';
}

// A separate owner-only RPC. Never call the shared household ledger with bank data.
export async function exchangeVault(
  uid: string,
  expected: number,
  payload: string | null,
) {
  const lease = currentWorkspace(),
    auth = active;
  if (!auth || !lease || lease.scope.userId !== uid) throw Error('session');
  const { data, error } = await timed(
    async (signal) =>
      await auth.client
        .rpc('finance_lab_vault', { expected, payload })
        .abortSignal(signal),
    lease.signal,
  );
  if (
    error ||
    !lease.isCurrent() ||
    auth !== active ||
    data?.uid !== uid ||
    !Number.isSafeInteger(data.rev) ||
    data.rev < 0
  )
    throw Error('access');
  if (payload !== null && (!data.saved || data.rev !== expected + 1))
    throw Error('conflict');
  return { rev: data.rev as number, box: data.box as string | null };
}
