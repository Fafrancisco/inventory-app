import type { Item } from './domain';

export const defaults = [
  'Despensa',
  'Frigorífico',
  'Arca',
  'Arca da arrecadação',
];
export function cleanPlace(name: string) {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ');
}
export function locationKey(name: string) {
  return cleanPlace(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
export function places(
  items: Item[],
  includeDefaults = false,
  saved: string[] = [],
) {
  const values = new Map<string, string>();
  for (const name of [
    ...saved,
    ...(includeDefaults ? defaults : []),
    ...items.map((i) => i.location),
  ]) {
    const key = locationKey(name);
    if (!values.has(key) && (!includeDefaults || key))
      values.set(key, cleanPlace(name));
  }
  return [...values.values()];
}
