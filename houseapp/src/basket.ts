import { useSyncExternalStore } from 'react';
import { profile } from './profile';
import type { Item } from './inventory/domain';
const listeners = new Set<() => void>();
let selected = new Set<string>();
let shortcut = '';
export function requestAction(action: string) {
  shortcut = action;
}
export function takeAction() {
  const action = shortcut;
  shortcut = '';
  return action;
}
export function resetBasket() {
  shortcut = '';
  selected = new Set();
  listeners.forEach((f) => f());
}
const key = (x: Item) =>
  JSON.stringify([
    profile(),
    x.id,
    x.name,
    x.quantity,
    x.minimum,
    x.unit,
    x.planned,
    x.location,
  ]);
export function useBasket(rows: Item[]) {
  const set = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => selected,
  );
  const marked = (x: Item) => set.has(key(x));
  return {
    marked,
    checked: rows.filter(marked),
    toggle(x: Item) {
      const next = new Set(rows.filter((r) => selected.has(key(r))).map(key));
      if (next.has(key(x))) next.delete(key(x));
      else next.add(key(x));
      selected = next;
      listeners.forEach((f) => f());
    },
  };
}
