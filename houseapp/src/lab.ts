import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import {
  AESEncryptionKey,
  AESKeySize,
  AESSealedData,
  aesEncryptAsync,
  aesDecryptAsync,
} from 'expo-crypto';
import { initialize, initializeScannedProducts } from './inventory/storage';

import { database, state, profile } from './profile';
export type Entry = { at: number; action: string };
export function record(action: string) {
  state.runSync('insert into log(at,action) values (?,?)', Date.now(), action);
  state.execSync('delete from log where id <= (select max(id)-50 from log)');
}
export function history() {
  return state.getAllSync<Entry>(
    'select at,action from log order by id desc limit 10',
  );
}
export function lastCopy() {
  return state.getFirstSync<{ at: number }>('select at from snapshot')?.at;
}
export function examples() {
  initialize();
  initializeScannedProducts();
  const db = database;
  db.withTransactionSync(() => {
    for (const [id, name, quantity, minimum, location] of [
      ['milk', 'Leite meio-gordo', 1, 2, 'Frigorífico'],
      ['rice', 'Arroz agulha', 3, 1, 'Despensa'],
      ['sugar', 'Açúcar amarelo', 0, 1, 'Despensa'],
      ['soap', 'Detergente da loiça', 2, 1, 'Cozinha'],
      ['eggs', 'Ovos', 6, 4, 'Frigorífico'],
    ] as const) {
      db.runSync(
        "insert or ignore into items(id,name,quantity,minimum,unit,location) values(?,?,?,?,'un',?)",
        'lab-' + id,
        name,
        quantity,
        minimum,
        location,
      );
    }
    db.runSync(
      "insert or ignore into shopping_requests values('lab-fruit','Maçãs','Fruteira')",
    );
  });
  record('Exemplos carregados');
}
async function key(create: boolean) {
  const keyId = 'houseapp.lab.backup.v1.' + profile();
  const stored = await SecureStore.getItemAsync(keyId);
  if (stored) return AESEncryptionKey.import(stored, 'base64');
  if (!create || lastCopy()) throw Error('Missing key');
  const generated = await AESEncryptionKey.generate(AESKeySize.AES256);
  await SecureStore.setItemAsync(keyId, await generated.encoded('base64'));
  return generated;
}
export async function snapshot(valid: () => boolean) {
  initialize();
  initializeScannedProducts();
  const db = database;
  const secret = await key(true);
  const bytes = await db.serializeAsync();
  const sealed = await aesEncryptAsync(bytes, secret);
  const data = await sealed.combined();
  if (!valid()) throw Error();
  state.runSync(
    'insert or replace into snapshot values(1,?,?)',
    Date.now(),
    data,
  );
  record('Cópia cifrada criada');
}
export async function restore(valid: () => boolean) {
  const secret = await key(false);
  const row = state.getFirstSync<{ data: Uint8Array }>(
    'select data from snapshot',
  );
  if (!row) throw Error();
  const data = await aesDecryptAsync(
    AESSealedData.fromCombined(row.data),
    secret,
  );
  const sourceDatabase = SQLite.deserializeDatabaseSync(data);
  try {
    if (
      sourceDatabase.getFirstSync<{ integrity_check: string }>(
        'pragma integrity_check',
      )?.integrity_check !== 'ok'
    )
      throw Error();
    sourceDatabase.getFirstSync('select * from items limit 1');
    const destDatabase = database;
    if (!valid()) throw Error();
    SQLite.backupDatabaseSync({ sourceDatabase, destDatabase });
    record('Inventário restaurado');
  } finally {
    sourceDatabase.closeSync();
  }
}
