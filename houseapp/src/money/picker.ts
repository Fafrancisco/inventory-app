import { File } from 'expo-file-system';
import { profile } from '../profile';
// Android's picker backgrounds and locks the app. Retain only the selected handle for a short re-entry window.
export let pending:
  | {
      uid: string;
      file: File;
      account: number;
      scope?: string;
      expires: number;
    }
  | undefined;
export function forgetFile() {
  pending = undefined;
}
export async function pick(uid: string, account: number, scope?: string) {
  forgetFile();
  const result = await File.pickFileAsync({});
  if (result.canceled || profile() !== uid) return;
  const token = (pending = {
    uid,
    account,
    scope,
    file: result.result,
    expires: Date.now() + 120000,
  });
  setTimeout(() => {
    if (pending === token) forgetFile();
  }, 120000);
}
