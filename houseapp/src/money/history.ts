import * as SecureStore from 'expo-secure-store';
import { secureStorage } from '@fafrancisco/auth-expo';
import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  getRandomBytes,
} from 'expo-crypto';
import { state, profile } from '../profile';
import { institutions, type Bank, type Panel } from './ais';
import {
  eligible,
  matchesConsent,
  reconcile,
  type History,
  type Archive,
} from './consolidate';
const keys = secureStorage(SecureStore);
let queue = Promise.resolve();
function serialize<T>(task: () => Promise<T>) {
  const result = queue.then(task);
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
function vault(uid: string, device: string, live: () => boolean) {
  const db = state;
  function check() {
    if (
      !live() ||
      db !== state ||
      uid !== profile() ||
      uid === 'demo' ||
      !/^[a-f0-9]{64}$/.test(device)
    )
      throw Error('session');
  }
  check();
  db.execSync(
    'CREATE TABLE IF NOT EXISTS personal_v1 (slot TEXT PRIMARY KEY, box BLOB NOT NULL)',
  );
  const slot = (bank: Bank) =>
    'house.lab.history.' +
    uid +
    '.' +
    device +
    '.' +
    institutions.indexOf(bank);
  async function erase(bank: Bank) {
    check();
    db.runSync('DELETE FROM personal_v1 WHERE slot=?', slot(bank));
    await keys.remove(slot(bank));
  }
  return { slot, check, db, erase };
}
export function clearHistory(uid: string, device: string, live: () => boolean) {
  return serialize(async () => {
    const v = vault(uid, device, live);
    for (const bank of institutions) await v.erase(bank);
  });
}
export function updateHistory(
  p: Panel,
  uid: string,
  device: string,
  authorized: Map<Bank, string>,
  live: () => boolean,
) {
  return serialize(async () => {
    const v = vault(uid, device, live);
    const history: History = {};
    let failed = false;
    for (const bank of institutions) {
      v.check();
      try {
        const x = p.links.find((l) => l.bank === bank);
        if (!x || x.until <= Date.now() || x.problem === 'access') {
          await v.erase(bank);
          continue;
        }
        if (!authorized.has(bank) || !eligible(x, Date.now())) continue;
        const slot = v.slot(bank),
          proof = authorized.get(bank)!;
        const record = v.db.getFirstSync<{ box: Uint8Array }>(
          'SELECT box FROM personal_v1 WHERE slot=?',
          slot,
        );
        let secret = await keys.read(slot);
        v.check();
        if (!secret) {
          if (!x.accounts.length) continue;
          secret = Array.from(getRandomBytes(32), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join('');
          await keys.write(slot, secret);
        }
        const aes = await AESEncryptionKey.import(secret, 'hex');
        v.check();
        let old: Archive | undefined;
        if (record) {
          try {
            const plain = await aesDecryptAsync(
              AESSealedData.fromCombined(record.box),
              aes,
            );
            v.check();
            old = JSON.parse(new TextDecoder().decode(plain));
          } catch {
            failed = true;
          }
        }
        v.check();
        if (!x.accounts.length) {
          if (
            old &&
            matchesConsent(x, old, slot, proof) &&
            eligible(x, Date.now())
          ) {
            x.accounts = old.current;
            history[bank] = old;
          }
          continue;
        }
        const next = reconcile(x, slot, proof, old);
        const sealed = await aesEncryptAsync(
          new TextEncoder().encode(JSON.stringify(next)),
          aes,
        );
        const box = await sealed.combined();
        v.check();
        if (!eligible(x, Date.now())) continue;
        v.db.runSync(
          'INSERT OR REPLACE INTO personal_v1(slot,box) VALUES (?,?)',
          slot,
          box,
        );
        history[bank] = next;
      } catch {
        failed = true;
      }
    }
    v.check();
    return { history, failed };
  });
}
