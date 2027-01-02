import { createScopedCache, sqliteStorage } from '@fafrancisco/storage';
import type { WorkspaceLease } from '@fafrancisco/workspace';
import { state } from './profile';
const adapters = new WeakMap<WorkspaceLease, ReturnType<typeof open>>();
async function open(lease: WorkspaceLease) {
  const storage = await sqliteStorage(state);
  return createScopedCache<number[]>({
    lease,
    storage,
    purpose: 'inventory-counts',
    schema: 1,
    ttlMs: 300000,
    decode(raw) {
      if (
        !Array.isArray(raw) ||
        raw.length !== 2 ||
        raw.some((n) => !Number.isSafeInteger(n) || n < 0)
      )
        throw Error('counts');
      return raw;
    },
  });
}
export function summary(lease: WorkspaceLease) {
  let cache = adapters.get(lease);
  if (!cache) {
    cache = open(lease);
    adapters.set(lease, cache);
    cache.catch(() => adapters.delete(lease));
  }
  return cache;
}
