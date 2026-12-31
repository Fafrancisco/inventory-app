import { LocationField, suggestLocation } from './location';
import { ProductStockView } from './product-stock-view';
import type { ProductStock } from './product-stock';
import { ItemIcon } from './item-icon';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DEFAULT_MINIMUM, type Item, parseQuantity } from './domain';
import { Button, ErrorText, Field, Tool } from './ui';
import { s, theme as c } from './theme';

export type Operations = {
  save: (item: Item) => Promise<boolean>;
  adjust: (item: Item, delta: number) => Promise<boolean>;
  remove: (item: Item) => Promise<boolean>;
  loadProducts?: (item: Item) => Promise<ProductStock[]>;
  adjustProduct?: (
    item: Item,
    barcode: string,
    delta: number,
  ) => Promise<boolean>;
};
export type Editor =
  | { mode: 'new'; place?: string | null }
  | { mode: 'edit' | 'adjust' | 'buy'; item: Item };
export const decimal = (n: number) => String(n).replace('.', ',');
export function ItemEditor({
  editor,
  act,
  items,
  close,
  local,
  disabled,
  message,
  save,
  adjust,
  remove,
  loadProducts,
  adjustProduct,
}: Operations & {
  editor: Editor;
  act: import('./workflows').Act;
  items: Item[];
  close: () => void;
  local: boolean;
  disabled: boolean;
  message?: string;
}) {
  const item = editor.mode === 'new' ? undefined : editor.item;
  const [name, setName] = useState(item?.name ?? '');
  const [quantity, setQuantity] = useState(
    editor.mode === 'buy' && item
      ? decimal(Math.max(1, Math.floor(item.minimum - item.quantity) + 1))
      : '1',
  );
  const [minimum, setMinimum] = useState(
    decimal(item?.minimum ?? DEFAULT_MINIMUM),
  );
  const [unit, setUnit] = useState(item?.unit ?? 'un');
  const [chosenLocation, setLocation] = useState(item?.location || null);
  const location =
    chosenLocation ??
    suggestLocation(items, name, editor.mode === 'new' ? editor.place : null);
  const [error, setError] = useState('');
  const [moving, setMoving] = useState(false);
  const [editing, setEditing] = useState(false);
  const viewing = editor.mode === 'edit' && !editing;
  const buy = editor.mode === 'buy';
  const changing = buy || editor.mode === 'adjust';
  const title = buy
    ? 'Registar compra'
    : changing
      ? 'Ajustar quantidade'
      : item
        ? 'Editar artigo'
        : 'Novo artigo';
  async function submit(direction = 1) {
    setError('');
    const q = parseQuantity(quantity),
      m = parseQuantity(minimum);
    if (q === null || (changing && q === 0) || m === null)
      return setError('Verifica as quantidades. Usa até três casas decimais.');
    if (changing && item) {
      if (direction < 0 && q > item.quantity)
        return setError(
          'Só tens ' + decimal(item.quantity) + ' ' + item.unit + ' em stock.',
        );
      if (direction > 0 && item.quantity + q > 999999999.999)
        return setError('A quantidade excede o limite.');
      if (await adjust(item, direction * q)) close();
      return;
    }
    if (!location.trim()) return setError('Escolhe ou escreve um local.');
    if (!name.trim() || !unit.trim())
      return setError('Indica o nome e a unidade do artigo.');
    if (
      await save({
        id: item?.id ?? '',
        name: name.trim(),
        quantity: item?.quantity ?? q,
        minimum: m,
        unit: unit.trim(),
        location: location.trim(),
      })
    )
      close();
  }
  function back() {
    if (!editing || !item) return close();
    setName(item.name);
    setUnit(item.unit);
    setMinimum(decimal(item.minimum));
    setLocation(item.location || null);
    setError('');
    setEditing(false);
  }
  const action = 'Arquivar';
  function confirmRemoval(target: Item) {
    Alert.alert(
      action + ' ' + target.name + '?',
      local
        ? 'Podes restaurar este artigo no separador Casa.'
        : 'O artigo sai do inventário da casa. O histórico fica guardado.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: action,
          style: 'destructive',
          onPress: async () => {
            if (await remove(target)) close();
          },
        },
      ],
    );
  }
  return (
    <Modal statusBarTranslucent animationType="slide" onRequestClose={back}>
      <SafeAreaView style={s.screen}>
        <KeyboardAvoidingView
          style={s.grow}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            key={editing ? 'edit' : 'view'}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.content}
          >
            <View style={s.row}>
              <Text style={[s.heading, s.grow]}>
                {viewing ? 'Detalhe do artigo' : title}
              </Text>
              <Tool
                icon={editing ? 'arrow-left' : 'close'}
                label={editing ? 'Voltar sem guardar' : 'Fechar'}
                onPress={back}
              />
            </View>
            {viewing && item && (
              <View style={[s.row, { paddingVertical: 8 }]}>
                <ItemIcon name={item.name} barcodes={item.barcodes} />
                <View style={[s.grow, s.stack]}>
                  <Text style={s.heading}>{item.name}</Text>
                  <Text style={s.body}>
                    {item.location || 'Sem local'} · Mín.{' '}
                    {decimal(item.minimum)} {item.unit}
                  </Text>
                </View>
                <Text style={[s.heading, { maxWidth: '45%' }]}>
                  {decimal(item.quantity)} {item.unit}
                </Text>
              </View>
            )}
            {viewing && item && (
              <View style={s.row}>
                <View style={s.grow}>
                  <Button
                    label={moving ? 'Cancelar mudança' : 'Mudar local'}
                    icon="map-marker-outline"
                    secondary
                    disabled={disabled}
                    onPress={() => {
                      setMoving(!moving);
                      setLocation(item.location || null);
                    }}
                  />
                </View>
                <Tool
                  icon="archive-outline"
                  label="Arquivar artigo"
                  disabled={disabled}
                  onPress={() => confirmRemoval(item)}
                />
              </View>
            )}
            {moving && viewing && item && (
              <View style={s.note}>
                <LocationField
                  items={items}
                  value={location}
                  choose={setLocation}
                  suggested={chosenLocation === null}
                />
                <Button
                  disabled={
                    disabled ||
                    !location.trim() ||
                    location.trim() === item.location
                  }
                  label={'Mover todo o stock para ' + location.trim()}
                  onPress={async () => {
                    if (await save({ ...item, location: location.trim() }))
                      close();
                  }}
                />
              </View>
            )}
            {editing && item && (
              <LocationField
                suggested={chosenLocation === null}
                items={items}
                value={location}
                choose={setLocation}
              />
            )}
            {item && viewing && !moving && loadProducts && adjustProduct && (
              <ProductStockView
                item={item}
                disabled={disabled}
                load={loadProducts}
                adjust={adjustProduct}
                targets={items.filter(
                  (i) => i.id !== item.id && i.unit === 'un',
                )}
                move={(barcode, target) =>
                  act({ type: 'relink', id: item.id, target, barcode })
                }
                onChanged={close}
              />
            )}
            {viewing ? null : changing && item ? (
              <>
                <View style={s.note}>
                  <View style={s.row}>
                    <ItemIcon name={item.name} barcodes={item.barcodes} />
                    <Text style={[s.name, s.grow]}>{item.name}</Text>
                  </View>
                  <Text style={s.body}>
                    {item.location || 'Sem local'} · {decimal(item.quantity)}{' '}
                    {item.unit} / Mínimo · {decimal(item.minimum)} {item.unit}
                  </Text>
                </View>
                <Field
                  label={
                    (buy ? 'Quantidade comprada' : 'Quantidade a ajustar') +
                    ' (' +
                    item.unit +
                    ')'
                  }
                  keyboardType="decimal-pad"
                  autoFocus
                  value={quantity}
                  onChangeText={setQuantity}
                />
                {buy && (
                  <Text style={s.body}>
                    O artigo sai das compras quando o stock ultrapassar o
                    mínimo.
                  </Text>
                )}
              </>
            ) : (
              <>
                <Field
                  label="Nome"
                  placeholder="Ex. Arroz"
                  maxLength={150}
                  autoFocus={!item}
                  value={name}
                  onChangeText={setName}
                />
                {!item && (
                  <LocationField
                    suggested={chosenLocation === null}
                    items={items}
                    value={location}
                    choose={setLocation}
                  />
                )}
                <View style={s.row}>
                  {!item && (
                    <View style={s.grow}>
                      <Field
                        label="Quantidade"
                        keyboardType="decimal-pad"
                        value={quantity}
                        onChangeText={setQuantity}
                      />
                    </View>
                  )}
                  <View style={s.grow}>
                    <Field
                      label="Unidade"
                      maxLength={20}
                      autoCapitalize="none"
                      value={unit}
                      onChangeText={setUnit}
                    />
                  </View>
                </View>
                <View style={s.stack}>
                  <Field
                    label="Stock mínimo"
                    keyboardType="decimal-pad"
                    value={minimum}
                    onChangeText={setMinimum}
                  />
                  <Text style={s.small}>
                    Ao atingir este valor ou ficar abaixo dele, o artigo entra
                    nas compras.
                  </Text>
                </View>
              </>
            )}
            {item && editing && (
              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                style={s.touch}
                onPress={() => confirmRemoval(item)}
              >
                <Text style={[s.link, { color: c.error }]}>
                  {action} artigo
                </Text>
              </Pressable>
            )}
          </ScrollView>
          <View
            style={{
              paddingHorizontal: 20,
              paddingVertical: 8,
              gap: 8,
              maxWidth: 680,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            <ErrorText message={error || message} />
            {viewing ? (
              <Button
                label="Editar artigo"
                icon="pencil-outline"
                disabled={disabled}
                onPress={() => setEditing(true)}
              />
            ) : (
              <Button
                testID="save-item"
                label={
                  buy
                    ? 'Adicionar ao inventário'
                    : changing
                      ? 'Aumentar'
                      : 'Guardar artigo'
                }
                disabled={disabled}
                onPress={() => void submit()}
              />
            )}
            {editor.mode === 'adjust' && (
              <Button
                label="Diminuir"
                secondary
                disabled={disabled}
                onPress={() => void submit(-1)}
              />
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
