import { secureStorage } from '@fafrancisco/auth-expo';
import * as SecureStore from 'expo-secure-store';
import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  getRandomBytes,
} from 'expo-crypto';
import { zlibSync, unzlibSync, strFromU8, strToU8 } from 'fflate';
import { exchangeVault } from '../google';
import type { Folders } from './archive';
const keys = secureStorage(SecureStore);
const slot = (uid: string, device: string) =>
  'house.lab.private.v1.' + uid + '.' + device;
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
export const newKey = () => hex(getRandomBytes(32));
export const knownKey = (uid: string, device: string) =>
  keys.read(slot(uid, device));
export const rememberKey = (uid: string, device: string, key: string) =>
  keys.write(slot(uid, device), key);
export async function readVault(uid: string, key: string) {
  const { rev, box } = await exchangeVault(uid, 0, null);
  if (rev === 0) return { rev, folders: {} as Folders };
  if (
    !box ||
    box.length > 2000000 ||
    box.length % 2 ||
    !/^[a-f0-9]+$/.test(box)
  )
    throw Error('invalid');
  try {
    const aes = await AESEncryptionKey.import(key, 'hex');
    const bytes = new Uint8Array(box.length / 2);
    for (let i = 0; i < bytes.length; i++)
      bytes[i] = parseInt(box.slice(i * 2, i * 2 + 2), 16);
    const plain = await aesDecryptAsync(AESSealedData.fromCombined(bytes), aes);
    const data = JSON.parse(
      strFromU8(unzlibSync(plain, { out: new Uint8Array(8000001) })),
    );
    if (data.uid !== uid || data.v !== 1 || data.rev !== rev || !data.folders)
      throw Error();
    return { rev, folders: data.folders as Folders };
  } catch {
    throw Error('key');
  }
}
export async function writeVault(
  uid: string,
  key: string,
  rev: number,
  folders: Folders,
) {
  const aes = await AESEncryptionKey.import(key, 'hex');
  const plain = strToU8(JSON.stringify({ v: 1, uid, rev: rev + 1, folders }));
  if (plain.length > 8000000) throw Error('size');
  const sealed = await aesEncryptAsync(zlibSync(plain), aes);
  const bytes = await sealed.combined();
  if (bytes.length > 1000000) throw Error('size');
  return (await exchangeVault(uid, rev, hex(bytes))).rev;
}
