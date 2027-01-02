import { useSyncExternalStore } from 'react';
let version = 0;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function notify() {
  version++;
  for (const fn of listeners) fn();
}
export function useRevision() {
  return useSyncExternalStore(subscribe, () => version);
}
