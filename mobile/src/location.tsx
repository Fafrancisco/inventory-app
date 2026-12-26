import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { Item } from './domain';
import { Field, Icon } from './ui';
import { s, theme as c } from './theme';

const defaults = ['Despensa', 'Frigorífico', 'Arca', 'Arca da arrecadação'];
export function locationKey(name: string) {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
export function places(items: Item[], includeDefaults = false) {
  const values = new Map<string, string>();
  for (const name of [
    ...(includeDefaults ? defaults : []),
    ...items.map((i) => i.location),
  ]) {
    const key = locationKey(name);
    if (!values.has(key) && (!includeDefaults || key))
      values.set(key, name.trim());
  }
  return [...values.values()];
}

export function locationIcon(place: string) {
  const key = locationKey(place);
  if (key.includes('arca') || key.includes('congelador')) return 'snowflake';
  if (key.includes('frigorifico')) return 'fridge-outline';
  if (key.includes('despensa')) return 'cupboard-outline';
  if (key.includes('arrecadacao')) return 'warehouse';
  return key ? 'map-marker-outline' : 'map-marker-off-outline';
}

export function LocationChoices({
  options,
  value,
  choose,
}: {
  options: string[];
  value: string | null;
  choose: (v: string) => void;
}) {
  return (
    <ScrollView
      style={{ flexGrow: 0, flexShrink: 1 }}
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
    >
      {options.map((place) => {
        const selected =
          value !== null && locationKey(value) === locationKey(place);
        return (
          <Pressable
            key={place}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => choose(place)}
            style={{
              backgroundColor: selected ? c.primary : c.soft,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 22,
              minHeight: 44,
              justifyContent: 'center',
              paddingHorizontal: 14,
            }}
          >
            <Icon
              name={locationIcon(place)}
              size={18}
              color={selected ? c.surface : c.primary}
            />
            <Text style={[s.label, { color: selected ? c.surface : c.ink }]}>
              {place || 'Sem local'}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// Group only products with similar storage habits. Keep fresh and frozen apart.
function family(name: string) {
  if (/\b(congelad[oa]s?|ultracongelad[oa]s?|gelados?|sorvetes?)\b/.test(name))
    return 'frozen';
  if (/\b(conservas?|latas?|po|seco|seca|uht|desidratad[oa]s?)\b/.test(name))
    return 'shelf';
  if (/\b(fresc[oa]s?|refrigerad[oa]s?)\b/.test(name)) return 'chilled';
  return name.match(/^[a-z]+/)?.[0] ?? '';
}

function preferred(rows: Item[]) {
  const counts = new Map<string, { name: string; count: number }>();
  for (const row of rows) {
    const key = locationKey(row.location);
    if (!key) continue;
    const entry = counts.get(key) ?? { name: row.location.trim(), count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  const [first, second] = [...counts.values()].sort(
    (a, b) => b.count - a.count,
  );
  return first && first.count !== second?.count ? first.name : undefined;
}

export function suggestLocation(
  items: Item[],
  name: string,
  filter?: string | null,
  productName = '',
) {
  if (filter?.trim()) return filter.trim();
  const key = locationKey(name);
  if (!key) return defaults[0];
  const exact = preferred(items.filter((i) => locationKey(i.name) === key));
  if (exact) return exact;
  // The generic article can omit packaging clues such as UHT.
  const description = family(locationKey(productName));
  const group = ['frozen', 'shelf', 'chilled'].includes(description)
    ? description
    : family(key);
  const known =
    group &&
    preferred(items.filter((i) => family(locationKey(i.name)) === group));
  if (known) return known;
  if (
    /^(peito de frango|carne picada|queijo|fiambre|iogurte|manteiga|cogumelos frescos|peixe fresco|salsichas frescas|presunto|tofu|salada lavada)\b/.test(
      key,
    ) &&
    group !== 'shelf' &&
    group !== 'frozen'
  )
    return 'Frigorífico';
  if (group === 'frozen') return 'Arca';
  if (
    group === 'chilled' ||
    /^(iogurtes?|queijos?|manteiga|fiambre|kefir|natas|ovos?|requeijao|leite|frango|carne|peixe|salmao|alface|espinafres|brocolos|cenouras?|enchidos?)$/.test(
      group,
    )
  )
    return 'Frigorífico';
  return 'Despensa';
}

export function LocationField({
  items,
  value,
  choose,
  suggested = false,
}: {
  items: Item[];
  value: string;
  choose: (v: string) => void;
  suggested?: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const options = places(items, true);
  const selected = value.trim();
  const ordered =
    selected && !custom
      ? [
          selected,
          ...options.filter((p) => locationKey(p) !== locationKey(selected)),
        ]
      : options;
  return (
    <View style={s.stack}>
      <View style={s.row}>
        <Text style={[s.label, s.grow]}>
          {suggested ? 'Local sugerido' : 'Onde fica guardado?'}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={custom && !selected}
          onPress={() => setCustom(!custom)}
          hitSlop={8}
          style={[s.row, { gap: 4, minHeight: 36 }]}
        >
          <Icon name={custom ? 'check' : 'plus'} size={18} color={c.primary} />
          <Text style={s.link}>{custom ? 'Concluir' : 'Outro local'}</Text>
        </Pressable>
      </View>
      <LocationChoices
        key={custom ? 'custom' : selected}
        options={ordered}
        value={value}
        choose={(place) => {
          setCustom(false);
          choose(place);
        }}
      />
      {custom && (
        <Field
          label="Nome do local"
          autoFocus
          selectTextOnFocus
          value={value}
          onChangeText={choose}
          maxLength={100}
          placeholder="Ex. Armário da cozinha"
        />
      )}
    </View>
  );
}
