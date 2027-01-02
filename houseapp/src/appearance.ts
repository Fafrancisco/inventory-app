import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
const key = 'house.lab.appearance';
let night = false;
try {
  night = SecureStore.getItem(key) === 'night';
} catch {
  /* use daylight */
}
const rebuild = new Set<() => void>(),
  listeners = new Set<() => void>();
export function themed<T extends object>(build: () => T) {
  const result = { ...build() };
  rebuild.add(() => Object.assign(result, build()));
  return result;
}
export function useNight() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => night,
  );
}
export function changeNight(next: boolean) {
  SecureStore.setItem(key, next ? 'night' : 'day');
  night = next;
  rebuild.forEach((update) => update());
  listeners.forEach((fn) => fn());
}
export const palette = themed(() =>
  night
    ? {
        sky: '#233d53',
        marine: '#99ccff',
        lilac: '#382f4a',
        plum: '#d6b7ff',
        rose: '#4d2832',
        surface: '#192e2a',
        ink: '#f0faf6',
        muted: '#acc4bd',
        primary: '#76e3bf',
        highlight: '#23493f',
        border: '#324b45',
        soft: '#0e211e',
        warning: '#443422',
        amber: '#ffca83',
        error: '#ff98a6',
        mint: '#2d4326',
        leaf: '#bae58e',
        blush: '#4a3027',
        coral: '#ffa282',
      }
    : {
        sky: '#e6f1ff',
        marine: '#265f9e',
        lilac: '#f0e9ff',
        plum: '#72469d',
        rose: '#fce6ea',
        surface: '#ffffff',
        ink: '#172f2c',
        muted: '#566e68',
        primary: '#086958',
        highlight: '#e2f5ee',
        border: '#e1ebe6',
        soft: '#f4f7f6',
        warning: '#fff2dc',
        amber: '#935000',
        error: '#b12539',
        mint: '#ecf6d8',
        leaf: '#416723',
        blush: '#ffe7d9',
        coral: '#b14b27',
      },
);
