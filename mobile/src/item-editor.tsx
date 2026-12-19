import { productsForItem } from './storage';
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
import { Item, parseQuantity } from './domain';
import { Button, ErrorText, Field, Tool } from './ui';
import { s, theme as c } from './theme';

export type Operations = {
  save: (item: Item) => Promise<boolean>;
  adjust: (item: Item, delta: number) => Promise<boolean>;
  remove: (item: Item) => Promise<boolean>;
};
export type Editor =
  { mode: 'new' } | { mode: 'edit' | 'adjust' | 'buy'; item: Item };
export const decimal = (n: number) => String(n).replace('.', ',');
export function ItemEditor({
  editor,
  close,
  local,
  disabled,
  message,
  save,
  adjust,
  remove,
}: Operations & {
  editor: Editor;
  close: () => void;
  local: boolean;
  disabled: boolean;
  message?: string;
}) {
  const item = editor.mode === 'new' ? undefined : editor.item;
  const [name, setName] = useState(item?.name ?? '');
  const [quantity, setQuantity] = useState('1');
  const [minimum, setMinimum] = useState(decimal(item?.minimum ?? 1));
  const [unit, setUnit] = useState(item?.unit ?? 'un');
  const [location, setLocation] = useState(item?.location ?? '');
  const [error, setError] = useState('');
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
  const action = local ? 'Eliminar' : 'Arquivar';
  function confirmRemoval(target: Item) {
    Alert.alert(
      action + ' ' + target.name + '?',
      local
        ? 'O artigo será eliminado deste dispositivo.'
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
    <Modal statusBarTranslucent animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.screen}>
        <KeyboardAvoidingView
          style={s.grow}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.content}
          >
            <View style={s.row}>
              <Text style={[s.heading, s.grow]}>{title}</Text>
              <Tool icon="close" label="Fechar" onPress={close} />
            </View>
            {changing && item ? (
              <>
                <View style={s.note}>
                  <View style={s.row}>
                    <ItemIcon name={item.name} />
                    <Text style={[s.name, s.grow]}>{item.name}</Text>
                  </View>
                  <Text style={s.body}>
                    Em casa · {decimal(item.quantity)} {item.unit} / Mínimo ·{' '}
                    {decimal(item.minimum)} {item.unit}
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
                <Field
                  label="Local"
                  maxLength={100}
                  value={location}
                  onChangeText={setLocation}
                  placeholder="Ex. Despensa (opcional)"
                />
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
            {local &&
              item &&
              !changing &&
              productsForItem(item.id).length > 0 && (
                <View style={s.note}>
                  <Text style={s.name}>Produtos associados</Text>
                  {productsForItem(item.id).map((product) => (
                    <Text key={product.barcode} style={s.body}>
                      {[
                        product.name,
                        product.brand,
                        product.size,
                        product.barcode,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ))}
                  <Text style={s.small}>
                    A quantidade é registada por artigo. O detalhe não indica
                    quantas embalagens de cada marca estão disponíveis.
                  </Text>
                </View>
              )}
            {item && !changing && (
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
