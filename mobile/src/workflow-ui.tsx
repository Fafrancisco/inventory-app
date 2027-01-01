import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { shoppingSuggestions, type Item } from './domain';
import { normalize, type Act, type Action } from './workflows';
import {
  captureInventorySwipe,
  completeInventorySwipe,
  inventorySwipeOffset,
  type InventorySwipeDirection,
} from './inventory-swipe';
import { LocationField, suggestLocation } from './location';
import { Button, Tool, Field, Icon } from './ui';
import { s, theme as c } from './theme';
import { ItemIcon } from './item-icon';

export function SwipeActions({
  children,
  archive,
  addToShopping,
  alreadyInShopping = false,
  disabled = false,
}: {
  children: React.ReactNode;
  archive?: () => void;
  addToShopping?: () => void;
  alreadyInShopping?: boolean;
  disabled?: boolean;
}) {
  const [x] = useState(() => new Animated.Value(0));
  const direction = useRef<InventorySwipeDirection | null>(null);
  const active = useRef(false);
  const cancelled = useRef(false);
  const latest = useRef({ archive, addToShopping, alreadyInShopping, disabled });
  latest.current = { archive, addToShopping, alreadyInShopping, disabled };
  const pan = useMemo(() => {
    const reset = () => {
      active.current = false;
      direction.current = null;
      cancelled.current = false;
      Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        const current = latest.current;
        if (active.current || current.disabled) return false;
        direction.current = captureInventorySwipe(g, {
          shopping: !!current.addToShopping || current.alreadyInShopping,
          archive: !!current.archive,
        });
        return direction.current !== null;
      },
      onPanResponderGrant: () => {
        active.current = true;
        cancelled.current = false;
        x.stopAnimation();
        x.setValue(0);
      },
      onPanResponderStart: (_, g) => {
        if (g.numberActiveTouches > 1) cancelled.current = true;
      },
      onPanResponderMove: (_, g) => {
        if (g.numberActiveTouches > 1) cancelled.current = true;
        if (latest.current.disabled || cancelled.current) x.setValue(0);
        else if (direction.current)
          x.setValue(inventorySwipeOffset(direction.current, g.dx));
      },
      onPanResponderRelease: (_, g) => {
        const current = latest.current;
        const action = completeInventorySwipe(
          direction.current,
          g,
          cancelled.current || current.disabled,
        );
        reset();
        if (action === 'shopping') current.addToShopping?.();
        if (action === 'archive') current.archive?.();
      },
      onPanResponderTerminate: reset,
      onPanResponderReject: reset,
    });
  }, [x]);
  if (!archive && !addToShopping && !alreadyInShopping) return <>{children}</>;
  return (
    <View style={{ overflow: 'hidden' }} {...pan.panHandlers}>
      {(addToShopping || alreadyInShopping) && (
        <Animated.View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            s.row,
            {
              position: 'absolute',
              left: 0,
              width: 168,
              top: 0,
              bottom: 0,
              gap: 8,
              paddingHorizontal: 10,
              borderRadius: 12,
              backgroundColor: c.highlight,
              opacity: x.interpolate({
                inputRange: [10, 90],
                outputRange: [0, 1],
                extrapolate: 'clamp',
              }),
            },
          ]}
        >
          <Icon
            name={
              alreadyInShopping ? 'basket-check-outline' : 'basket-plus-outline'
            }
            color={c.primary}
            size={24}
          />
          <Text style={[s.link, { flexShrink: 1 }]}>
            {alreadyInShopping ? 'Já nas compras' : 'Adicionar às compras'}
          </Text>
        </Animated.View>
      )}
      {archive && (
        <Animated.View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            s.row,
            {
              position: 'absolute',
              right: 6,
              top: 0,
              bottom: 0,
              opacity: x.interpolate({
                inputRange: [-90, -10],
                outputRange: [1, 0],
                extrapolate: 'clamp',
              }),
            },
          ]}
        >
          <Icon name="archive-outline" color={c.primary} size={22} />
          <Text style={s.link}>Arquivar</Text>
        </Animated.View>
      )}
      <Animated.View
        style={{ backgroundColor: c.surface, transform: [{ translateX: x }] }}
      >
        {children}
      </Animated.View>
    </View>
  );
}
export type Panel = 'archive' | 'plan' | Item;
export function WorkPanel({
  panel,
  items,
  archived,
  shoppingRows,
  act,
  close,
  disabled,
  message,
}: {
  panel: Panel;
  items: Item[];
  archived: Item[];
  shoppingRows: Item[];
  act: Act;
  close: () => void;
  disabled: boolean;
  message?: string;
}) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [place, setPlace] = useState<string | null>(null);
  const [chosenArticle, setChosenArticle] = useState<string | null>(null);
  const suggestions = useMemo(
    () => (panel === 'plan' ? shoppingSuggestions(items, name) : []),
    [items, name, panel],
  );
  const shoppingNames = useMemo(
    () => new Set(shoppingRows.map((item) => normalize(item.name))),
    [shoppingRows],
  );
  const alreadyShopping = shoppingNames.has(normalize(name));
  const [qty, setQty] = useState('1');
  const [selected, select] = useState('');
  const location = place ?? suggestLocation(items, name);
  const matches =
    typeof panel === 'string'
      ? []
      : items.filter(
          (i) => i.unit === 'un' && normalize(i.name) === normalize(panel.name),
        );
  const target = matches.length === 1 ? matches[0]?.id : selected;
  const run = async (action: Action) => {
    if (saving || disabled) return;
    setSaving(true);
    try {
      if ((await act(action)) && panel !== 'archive') close();
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.screen}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 20, gap: 18 }}
        >
          <View style={s.row}>
            <Text style={[s.heading, s.grow]}>
              {panel === 'archive'
                ? 'Artigos arquivados'
                : panel === 'plan'
                  ? 'Adicionar às compras'
                  : panel.name}
            </Text>
            <Tool icon="close" label="Fechar" onPress={close} />
          </View>
          {!!message && <Text style={s.error}>{message}</Text>}
          {panel === 'archive' ? (
            <>
              {!archived.length && (
                <Text style={s.body}>Não há artigos arquivados.</Text>
              )}
              {archived.map((i) => (
                <View key={i.id} style={s.note}>
                  <View style={s.row}>
                    <ItemIcon name={i.name} barcodes={i.barcodes} />
                    <View style={s.grow}>
                      <Text style={s.name}>{i.name}</Text>
                      <Text style={s.small}>
                        {i.quantity} {i.unit} · {i.location || 'Sem local'}
                      </Text>
                    </View>
                    <Tool
                      icon="delete-outline"
                      label={'Eliminar definitivamente ' + i.name}
                      disabled={saving || disabled}
                      onPress={() =>
                        Alert.alert(
                          'Eliminar ' + i.name + ' definitivamente?',
                          'O artigo, as embalagens e os movimentos serão eliminados para todos. Não podes desfazer.',
                          [
                            { text: 'Cancelar', style: 'cancel' },
                            {
                              text: 'Eliminar definitivamente',
                              style: 'destructive',
                              onPress: () =>
                                void run({
                                  type: 'purge',
                                  id: i.id,
                                  stamp: i.archived_at!,
                                }),
                            },
                          ],
                        )
                      }
                    />
                  </View>
                  <Button
                    secondary
                    disabled={saving || disabled}
                    label="Restaurar"
                    onPress={() =>
                      void run({
                        type: 'restore',
                        id: i.id,
                        stamp: i.archived_at!,
                      })
                    }
                  />
                </View>
              ))}
            </>
          ) : panel === 'plan' ? (
            <>
              <Field
                label="O que falta?"
                placeholder="Ex. Iogurte natural"
                autoFocus
                maxLength={150}
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  if (chosenArticle !== null) {
                    setChosenArticle(null);
                    setPlace(null);
                  }
                }}
              />
              {chosenArticle === null && (suggestions.length > 0 || !!name.trim()) && (
                <View style={s.stack}>
                  {suggestions.length > 0 ? (
                    <>
                      <Text style={s.label}>
                        Artigos existentes ({suggestions.length})
                      </Text>
                      <ScrollView
                        style={{ maxHeight: 208 }}
                        nestedScrollEnabled
                        keyboardShouldPersistTaps="handled"
                      >
                        {suggestions.map((item) => {
                          const inShopping = shoppingNames.has(
                            normalize(item.name),
                          );
                          return (
                            <Pressable
                              key={item.id}
                              accessibilityRole="button"
                              accessibilityLabel={
                                item.name + ' · ' + (item.location || 'Sem local') +
                                (inShopping ? ' · Já nas compras' : '')
                              }
                              accessibilityState={{
                                disabled: inShopping || saving || disabled,
                              }}
                              disabled={inShopping || saving || disabled}
                              onPress={() => {
                                setName(item.name);
                                setPlace(item.location.trim() || null);
                                setChosenArticle(item.id);
                                Keyboard.dismiss();
                              }}
                              style={({ pressed }) => [
                                s.row,
                                s.line,
                                { paddingVertical: 6 },
                                pressed && s.faded,
                              ]}
                            >
                              <ItemIcon name={item.name} barcodes={item.barcodes} />
                              <View style={s.grow}>
                                <Text style={s.name}>{item.name}</Text>
                                <Text style={s.small}>
                                  {item.location || 'Sem local'} · {item.quantity} {item.unit}
                                </Text>
                              </View>
                              {inShopping ? (
                                <Text style={[s.small, { color: c.primary }]}>Já nas compras</Text>
                              ) : (
                                <Icon name="chevron-right" size={22} color={c.primary} />
                              )}
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </>
                  ) : !!name.trim() && (
                    <Text style={s.small}>
                      Não há artigos correspondentes. Podes adicionar um novo.
                    </Text>
                  )}
                </View>
              )}
              {alreadyShopping && (
                <Text style={s.small}>Este artigo já está na lista de compras.</Text>
              )}
              <LocationField
                items={items}
                value={location}
                suggested={place === null}
                choose={setPlace}
              />
              <Text style={s.small}>
                Só entra no inventário quando registares a compra.
              </Text>
              <Button
                label="Adicionar à lista"
                disabled={
                  saving || disabled || alreadyShopping ||
                  !name.trim() || !location.trim()
                }
                onPress={() =>
                  void run({
                    type: 'plan',
                    name: name.trim(),
                    location: location.trim(),
                  })
                }
              />
            </>
          ) : (
            <>
              <Field
                label="Unidades compradas"
                keyboardType="number-pad"
                value={qty}
                maxLength={9}
                onChangeText={setQty}
              />
              <Text style={s.body}>
                {matches.length === 0
                  ? 'Criar no inventário · ' + panel.location
                  : matches.length === 1
                    ? 'Somar a ' + matches[0].name + ' · ' + matches[0].location
                    : 'Escolhe o destino'}
              </Text>
              {matches.length > 1 &&
                matches.map((i) => (
                  <Button
                    key={i.id}
                    secondary={i.id !== target}
                    label={
                      i.name + ' · ' + i.location + ' · ' + i.quantity + ' un'
                    }
                    onPress={() => select(i.id)}
                  />
                ))}
              <Button
                label="Registar compra"
                disabled={
                  disabled ||
                  !/^\d+$/.test(qty) ||
                  Number(qty) < 1 ||
                  (matches.length > 1 && !target)
                }
                onPress={() =>
                  void run({
                    type: 'buy',
                    id: panel.id,
                    quantity: Number(qty),
                    target: target || undefined,
                  })
                }
              />
              <Button
                secondary
                label="Retirar da lista"
                disabled={saving || disabled}
                onPress={() => void run({ type: 'cancel', id: panel.id })}
              />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
