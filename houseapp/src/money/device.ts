import { NativeModules, Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { singleFlight } from '@fafrancisco/core';
import { createHttpClient } from '@fafrancisco/http';
import { currentWorkspace } from '../google';
import type { Action, Bank } from './ais';

export const endpoint =
  'https://banking-service-lab.filipealexandrefrancisco.workers.dev';
type Command =
  | Action
  | 'cancelPC'
  | 'open'
  | 'pushOn'
  | 'pushOff'
  | 'enroll'
  | 'approve'
  | 'remove'
  | 'freeze'
  | 'recover'
  | 'resume'
  | 'deny';
type Args = {
  route?: import('./authorize').Route;
  ticket?: string;
  bank?: Bank;
  otp?: string;
  recovery?: string;
  target?: string;
};
export type Security = {
  id: string;
  primary: boolean;
  locked: boolean;
  recoveryReady: boolean;
  devices: string[];
  pending: string[];
  requests?: import('./pairing').Ticket[];
  pushEnabled?: boolean;
  audit: { time: number; event: string; id: string }[];
};
const titles: Record<Command, string> = {
  pushOn: 'Ativar avisos de pedidos',
  pushOff: 'Desativar avisos',
  open: 'Verificar dispositivo e consultar contas autorizadas',
  status: 'Consultar ligações e dispositivos',
  catalogue: 'Validar catálogo de bancos',
  connect: 'Iniciar autorização de leitura',
  cancelPC: 'Cancelar ligação no computador',
  refresh: 'Ler saldo e movimentos',
  revoke: 'Revogar acesso ao banco',
  enroll: 'Registar este dispositivo',
  approve: 'Aprovar novo dispositivo',
  remove: 'Revogar dispositivo',
  freeze: 'Bloquear todos os dispositivos',
  recover: 'Recuperar e substituir todos os dispositivos',
  resume: 'Reabrir consultas',
  deny: 'Recusar dispositivo',
};
const hash = (value: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value);
const keys = NativeModules.LabDeviceKeys;
const getKey = singleFlight(async (scope: string): Promise<string> => {
  if (!keys || Platform.OS !== 'android' || Number(Platform.Version) < 30)
    throw Error('device');
  try {
    return await keys.identify(scope);
  } catch {
    throw Error('device');
  }
});
export async function identity(uid: string) {
  const user = await hash('lab-banking-v2/' + uid);
  const pub = await getKey(user);
  return { pub, user, id: await hash(pub) };
}
export async function eraseKey(uid: string) {
  await keys.erase(await hash('lab-banking-v2/' + uid));
}
// A native biometric prompt can temporarily take Android window focus.
let promptSignal: AbortSignal | undefined;
export const signing = () => !!promptSignal && !promptSignal.aborted;
export async function sendSigned<T>(
  uid: string,
  signal: AbortSignal,
  action: Command,
  args: Args,
  decode: (r: unknown) => T,
) {
  const lease = currentWorkspace();
  const valid = () =>
    !!lease &&
    lease === currentWorkspace() &&
    lease.scope.userId === uid &&
    !signal.aborted;
  if (!valid()) throw Error('access');
  const { pub, user } = await identity(uid);
  const nonce = Array.from(Crypto.getRandomBytes(16), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');
  const proof = JSON.stringify({
    aud: endpoint + '/v2',
    pub,
    user,
    nonce,
    ts: Date.now(),
    action,
    ...args,
  });
  if (!valid()) throw Error('access');
  let signature: string;
  try {
    promptSignal = signal;
    signature = await keys.sign(
      user,
      proof,
      titles[action] +
        (action === 'connect' && args.route
          ? ' · ' +
            { app: 'App', browser: 'Navegador', desktop: 'Computador' }[
              args.route
            ]
          : '') +
        (args.bank
          ? ' · ' + args.bank
          : args.ticket
            ? ' · ' + args.ticket.slice(0, 8).toUpperCase()
            : args.target
              ? ' · ' + args.target.slice(0, 16)
              : ''),
    );
  } catch {
    throw Error('device');
  } finally {
    if (promptSignal === signal) promptSignal = undefined;
  }
  if (!valid()) throw Error('access');
  const client = createHttpClient({ origin: endpoint, timeoutMs: 55000 });
  const r = await client.request({
    path: '/v2',
    method: 'POST',
    body: { proof, signature },
    decode,
    signal,
  });
  if (!valid()) throw Error('access');
  if (!r.ok)
    throw Error(
      r.error.kind === 'http' && r.error.status === 429
        ? 'limited'
        : 'provider',
    );
  return r.value;
}
