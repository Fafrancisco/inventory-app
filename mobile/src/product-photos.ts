import { listPhoto } from './food-catalog';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useSyncExternalStore, useState } from 'react';

const photos = new Map<string, string>();
const pending = new Map<string, Promise<void>>();
const demand = new Map<string, number>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function update(code: string, uri: string) {
  photos.set(code, uri);
  listeners.forEach((listener) => listener());
}

// Cache only public Open Food Facts URLs, independently of the household.
export function rememberPhoto(code: string, uri: string | undefined) {
  if (
    !uri?.startsWith('https://images.openfoodfacts.org/') ||
    photos.get(code) === uri
  )
    return;
  update(code, uri);
  void Storage.setItemAsync('off-photo:' + code, uri).catch(() => {});
}

function restore(code: string) {
  if (photos.has(code)) return;
  const existing = pending.get(code);
  if (existing) return existing;
  const job = readPhoto(code);
  pending.set(code, job);
  return job;
}

async function readPhoto(code: string) {
  try {
    const uri = await Storage.getItemAsync('off-photo:' + code);
    if (!photos.has(code))
      update(
        code,
        uri?.startsWith('https://images.openfoodfacts.org/') ? uri : '',
      );
  } catch {
    // A cache miss must never block the inventory.
  } finally {
    pending.delete(code);
  }
}

export function useProductPhoto(codes: string[], autoLoad: boolean) {
  const [failed, setFailed] = useState<string[]>([]);
  const snapshot = () => {
    for (const code of codes) {
      const uri = photos.get(code);
      if (uri && !failed.includes(uri)) return uri;
    }
    return '';
  };
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    if (!codes.length) return;
    let active = true;
    if (autoLoad)
      for (const code of codes) demand.set(code, (demand.get(code) ?? 0) + 1);
    async function load() {
      await Promise.all(codes.map(restore));
      if (!autoLoad) return;
      for (const code of codes) {
        if (!active) return;
        const stored = photos.get(code);
        if (stored) {
          if (failed.includes(stored)) continue;
          return;
        }
        const uri = await listPhoto(
          code,
          () => demand.has(code) && !photos.get(code),
        );
        if (uri && !failed.includes(uri)) {
          if (!photos.get(code)) rememberPhoto(code, uri);
          return;
        }
      }
    }
    void load();
    // Recover visible rows after temporary network failures without reopening the detail.
    const retry = autoLoad
      ? setTimeout(() => {
          if (active && !codes.some((c) => photos.get(c))) {
            if (failed.length) setFailed([]);
            else void load();
          }
        }, 45000)
      : undefined;
    return () => {
      clearTimeout(retry);
      active = false;
      if (autoLoad)
        for (const code of codes) {
          const count = (demand.get(code) ?? 1) - 1;
          if (count) demand.set(code, count);
          else demand.delete(code);
        }
    };
  }, [codes, autoLoad, failed]);
  function rejectPhoto() {
    if (!current || failed.includes(current)) return;
    setFailed((previous) => [...previous, current]);
    for (const code of codes) {
      if (photos.get(code) !== current) continue;
      update(code, '');
      void Storage.removeItemAsync('off-photo:' + code).catch(() => {});
    }
  }
  return { uri: current, rejectPhoto };
}
