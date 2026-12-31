import React, { useContext, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Item } from './domain';
import { SavedLocations, locationIcon } from './location';
import { cleanPlace, locationKey, places } from './places';
import { s, theme as c } from './theme';
import { Button, Field, Icon, Tool } from './ui';

export function HouseLocations({
  items,
  disabled,
  save,
  open,
}: {
  items: Item[];
  disabled: boolean;
  save: (name: string) => Promise<boolean>;
  open: (name: string) => void;
}) {
  const saved = useContext(SavedLocations);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const names = places(items, false, saved)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'pt'));
  const name = cleanPlace(draft ?? '');
  const duplicate = names.some((n) => locationKey(n) === locationKey(name));
  const blocked = disabled || saving || !locationKey(name) || duplicate;
  async function submit() {
    if (blocked) return;
    setSaving(true);
    try {
      if (await save(name)) setDraft(null);
      else setError('Não foi possível guardar. Verifica se o local já existe.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <View style={s.stack}>
      <View style={s.row}>
        <Text style={[s.heading, s.grow]}>Locais</Text>
        <Tool
          icon={draft === null ? 'plus' : 'close'}
          solid={draft === null}
          label={draft === null ? 'Adicionar local' : 'Cancelar'}
          disabled={saving || disabled}
          onPress={() => {
            setDraft(draft === null ? '' : null);
            setError('');
          }}
        />
      </View>
      {draft !== null ? (
        <View style={s.note}>
          <Field
            autoFocus
            label="Nome do local"
            placeholder="Ex. Armário da cozinha"
            maxLength={100}
            value={draft}
            editable={!saving}
            onChangeText={(v) => {
              setDraft(v);
              setError('');
            }}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
          />
          {(duplicate || error) && (
            <Text style={s.error}>
              {duplicate ? 'Este local já existe.' : error}
            </Text>
          )}
          <Button
            label="Guardar local"
            disabled={blocked}
            onPress={() => void submit()}
          />
        </View>
      ) : !names.length ? (
        <Text style={s.body}>Usa o + para criar o primeiro local.</Text>
      ) : null}
      {names.map((n) => {
        const count = items.filter(
          (i) => locationKey(i.location) === locationKey(n),
        ).length;
        return (
          <Pressable
            key={n}
            accessibilityRole="button"
            onPress={() => open(n)}
            style={[s.row, s.line]}
          >
            <Icon name={locationIcon(n)} size={22} color={c.primary} />
            <Text style={[s.name, s.grow]}>{n}</Text>
            <Text style={s.small}>
              {count === 1 ? '1 artigo' : count + ' artigos'}
            </Text>
            <Icon name="chevron-right" size={20} color={c.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}
