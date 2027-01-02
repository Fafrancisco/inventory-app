import {
  AESEncryptionKey,
  AESSealedData,
  aesEncryptAsync,
  aesDecryptAsync,
} from 'expo-crypto';
import type { Bank, Panel, Summary } from './ais';

// Only ciphertext survives a screen unmount. The Worker returns the current
// session key on authenticated open or refresh, never from local storage.
const memory = new Map<
  Bank,
  {
    device: string;
    updated: number;
    until: number;
    box: Uint8Array;
    timer: ReturnType<typeof setTimeout>;
  }
>();
function drop(bank: Bank) {
  const old = memory.get(bank);
  if (old) {
    clearTimeout(old.timer);
    old.box.fill(0);
    memory.delete(bank);
  }
}
export function purgeBanks() {
  for (const bank of memory.keys()) drop(bank);
}
export async function restore(
  panel: Panel,
  device: string,
  live: () => boolean,
) {
  if (!live()) return;
  const now = Date.now();
  for (const [bank, stored] of memory) {
    if (
      stored.device !== device ||
      !panel.links.some(
        (x) =>
          x.bank === bank &&
          !x.problem &&
          x.updated === stored.updated &&
          x.until === stored.until,
      )
    )
      drop(bank);
  }
  for (const x of panel.links) {
    const wire = x as typeof x & { viewKey?: string };
    const key = wire.viewKey;
    delete wire.viewKey;
    const ttl = Math.min(x.until, x.updated + 21600000) - now;
    if (
      !live() ||
      ttl <= 0 ||
      x.problem ||
      typeof key !== 'string' ||
      !/^[a-f0-9]{64}$/.test(key)
    )
      continue;
    try {
      const aes = await AESEncryptionKey.import(key, 'hex');
      if (!live()) return;
      if (x.accounts.length) {
        const sealed = await aesEncryptAsync(
          new TextEncoder().encode(JSON.stringify(x.accounts)),
          aes,
        );
        const box = await sealed.combined();
        if (!live()) return;
        drop(x.bank);
        const bank = x.bank;
        memory.set(bank, {
          device,
          updated: x.updated,
          until: x.until,
          box,
          timer: setTimeout(() => drop(bank), ttl),
        });
      } else {
        const prior = memory.get(x.bank);
        if (
          !prior ||
          prior.device !== device ||
          prior.updated !== x.updated ||
          prior.until !== x.until
        )
          continue;
        const plain = await aesDecryptAsync(
          AESSealedData.fromCombined(prior.box),
          aes,
        );
        if (!live() || memory.get(x.bank) !== prior) return;
        const accounts: Summary[] = JSON.parse(new TextDecoder().decode(plain));
        if (Array.isArray(accounts) && accounts.length === x.count)
          x.accounts = accounts;
      }
    } catch {
      // A cache miss never triggers another provider call.
      if (live()) drop(x.bank);
    }
  }
}
