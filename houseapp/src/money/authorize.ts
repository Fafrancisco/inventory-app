import { createHttpClient } from '@fafrancisco/http';
import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';
import { bankURL, institutions, type Bank } from './ais';
import { endpoint } from './device';
export type Route = 'app' | 'browser' | 'desktop';
export type Desktop = {
  code: string;
  bank: Bank;
  watch: string;
  expires: number;
  until: number;
};
export function desktopInfo(raw: unknown, expected?: Bank) {
  const d = raw as Desktop;
  if (
    !d ||
    !institutions.includes(d.bank) ||
    (expected && expected !== d.bank) ||
    typeof d.code !== 'string' ||
    (d.code !== '' && !/^[A-HJ-NP-Z2-9]{12}$/.test(d.code)) ||
    typeof d.watch !== 'string' ||
    !/^[a-f0-9]{64}$/.test(d.watch) ||
    !Number.isSafeInteger(d.expires) ||
    !Number.isSafeInteger(d.until) ||
    d.until <= Date.now() ||
    d.until - d.expires !== 420000
  )
    throw Error('provider');
  return {
    bank: d.bank,
    code: d.code,
    watch: d.watch,
    expires: d.expires,
    until: d.until,
  };
}
export async function launch(url: string, route: Route = 'app') {
  const safe = bankURL(url);
  if (route === 'desktop') throw Error('provider');
  if (route === 'browser') {
    const result = await WebBrowser.openBrowserAsync(safe, {
      showTitle: true,
      enableBarCollapsing: false,
    });
    if (result.type !== 'opened' && result.type !== 'dismiss')
      throw Error('browser');
  } else await Linking.openURL(safe);
}
export async function checkPhase(watch: string, signal: AbortSignal) {
  const client = createHttpClient({ origin: endpoint, timeoutMs: 8000 });
  const r = await client.request({
    path: '/pc/state',
    method: 'POST',
    body: { watch },
    signal,
    decode: (raw: unknown) => {
      const v = (raw as { phase?: unknown }).phase;
      if (v !== 'done' && v !== 'claimed' && v !== 'closed' && v !== 'waiting')
        throw Error();
      return v;
    },
  });
  if (!r.ok) throw Error('provider');
  return r.value;
}
