import { ItemIcon } from './item-icon';
import React, { useState, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Item, needsRestocking, needsShopping, searchItems } from './domain';
import { ItemEditor, Editor, Operations, decimal } from './item-editor';
import { Button, Icon, Pantry, Tool } from './ui';
import { s, theme as c } from './theme';

const tabs = [
  ['Inventário', 'archive-outline'],
  ['Compras', 'basket-outline'],
  ['Casa', 'home-outline'],
] as const;
type Props = Operations & {
  items: Item[];
  house: string;
  settings: React.ReactNode;
  notice?: React.ReactNode;
  disabled: boolean;
  loading?: boolean;
  message?: string;
  refresh?: () => void;
  local?: boolean;
  failed?: boolean;
  onScan?: () => void;
};
export function Inventory({
  items,
  house,
  settings,
  notice,
  disabled,
  loading = false,
  message,
  refresh,
  local = false,
  failed,
  onScan,
  ...actions
}: Props) {
  const [tab, setTab] = useState(0);
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const { width, fontScale } = useWindowDimensions();
  const shopping = tab === 1,
    home = tab === 2;
  const low = items.filter(needsShopping).length;
  const visible = useMemo(
    () => searchItems(items, query, shopping),
    [query, shopping, items],
  );
  const searching = !!query.trim();
  const add = () => setEditor({ mode: 'new' });
  const switchTo = (index: number) => {
    Keyboard.dismiss();
    setQuery('');
    setTab(index);
  };
  const header = (
    <View style={s.stack}>
      <View style={s.row}>
        <Icon
          name={local ? 'cellphone' : 'home-outline'}
          color={c.primary}
          size={18}
        />
        <Text numberOfLines={1} style={[s.link, s.grow]}>
          {house}
        </Text>
      </View>
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.title, s.grow]}>
          {tabs[tab][0]}
        </Text>
        {!tab && onScan && (
          <Tool
            icon="barcode-scan"
            label="Ler código de barras"
            disabled={disabled}
            onPress={onScan}
          />
        )}
        {!tab && items.length > 0 && (
          <Tool
            icon="plus"
            solid
            label="Adicionar artigo"
            testID="add-item"
            disabled={disabled}
            onPress={add}
          />
        )}
      </View>
      {shopping && (
        <Text style={s.body}>
          Regista o que compraste para atualizar o inventário.
        </Text>
      )}
    </View>
  );
  function renderItem({ item }: { item: Item }) {
    const lowStock = needsRestocking(item);
    const inShopping = needsShopping(item);
    const count = decimal(item.quantity);
    const narrow =
      width < 360 ||
      fontScale > 1.45 ||
      count.length > 5 ||
      item.unit.length > 6;
    const edit = () => setEditor({ mode: 'edit', item });
    const change = () => setEditor({ mode: shopping ? 'buy' : 'adjust', item });
    return (
      <View
        style={[
          s.line,
          s.row,
          narrow && { flexDirection: 'column', alignItems: 'stretch' },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            'Editar ' +
            item.name +
            ', ' +
            count +
            ' ' +
            item.unit +
            ', mínimo ' +
            decimal(item.minimum) +
            ' ' +
            item.unit +
            ', ' +
            item.location
          }
          disabled={disabled}
          onPress={edit}
          style={({ pressed }) => [
            s.row,
            !narrow && s.grow,
            pressed && s.faded,
          ]}
        >
          <ItemIcon name={item.name} />
          <View style={[s.grow, s.stack]}>
            <Text style={s.name}>{item.name}</Text>
            <Text style={s.small}>
              {item.location ? item.location + ' · ' : ''}
              {shopping ? count + ' ' + item.unit + ' · ' : ''}Mín.{' '}
              {decimal(item.minimum)} {item.unit}
            </Text>
            {shopping && item.manual_shopping && (
              <Text style={s.small}>Adicionado manualmente</Text>
            )}
            {lowStock && !shopping && (
              <Text style={v.flag}>
                {item.quantity === 0 ? 'Esgotado' : 'A repor'}
              </Text>
            )}
          </View>
        </Pressable>
        {shopping ? (
          <Button
            label="Comprei"
            icon="check"
            secondary
            disabled={disabled}
            onPress={change}
          />
        ) : (
          <View style={[v.itemActions, width >= 520 && !narrow && s.row]}>
            <View style={[s.row, v.counter]}>
              <Tool
                label={'Diminuir ' + item.name}
                icon="minus"
                disabled={disabled || item.quantity === 0}
                onPress={() =>
                  void actions.adjust(item, -Math.min(1, item.quantity))
                }
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  'Ajustar ' + item.name + ', ' + count + ' ' + item.unit
                }
                disabled={disabled}
                style={[s.touch, { maxWidth: narrow ? 150 : 64 }]}
                onPress={change}
              >
                <Text
                  style={[s.name, s.center, { fontVariant: ['tabular-nums'] }]}
                >
                  {count}
                </Text>
                <Text style={[s.small, s.center]}>{item.unit}</Text>
              </Pressable>
              <Tool
                label={'Aumentar ' + item.name}
                icon="plus"
                disabled={disabled || item.quantity + 1 > 999999999.999}
                onPress={() => void actions.adjust(item, 1)}
              />
            </View>
            <Tool
              testID={'shopping-' + item.id}
              icon={inShopping ? 'basket-check-outline' : 'basket-plus-outline'}
              label={
                item.manual_shopping
                  ? 'Retirar pedido manual de compras: ' + item.name
                  : lowStock
                    ? item.name + ' já está nas compras por stock mínimo'
                    : 'Adicionar ' + item.name + ' à lista de compras'
              }
              solid={inShopping}
              disabled={disabled || (lowStock && !item.manual_shopping)}
              onPress={() => void actions.setShopping(item, !item.manual_shopping)}
            />
          </View>
        )}
      </View>
    );
  }
  return (
    <SafeAreaView style={s.screen}>
      <View style={v.frame}>
        <View style={v.top}>
          {header}
          {notice}
          {!home && items.length > 0 && (
            <View style={[s.row, v.search]}>
              <Icon name="magnify" color={c.muted} size={22} />
              <TextInput
                accessibilityLabel="Procurar artigo ou local"
                value={query}
                onChangeText={setQuery}
                placeholder="Procurar artigo ou local"
                returnKeyType="search"
                autoCorrect={false}
                placeholderTextColor={c.muted}
                style={[s.grow, v.input]}
              />
              {!!query && (
                <Tool
                  label="Limpar pesquisa"
                  icon="close"
                  onPress={() => setQuery('')}
                />
              )}
            </View>
          )}
        </View>
        <FlatList
          key={tab}
          data={home ? [] : visible}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onRefresh={refresh}
          refreshing={loading}
          contentContainerStyle={v.list}
          ListHeaderComponent={
            home ? (
              <View style={{ gap: 16 }}>{settings}</View>
            ) : visible.length ? (
              <View style={[s.row, v.caption]}>
                <Text style={[s.small, s.grow]}>
                  {visible.length} {visible.length === 1 ? 'artigo' : 'artigos'}
                </Text>
                {!shopping && low > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    style={[s.row, s.touch]}
                    onPress={() => switchTo(1)}
                  >
                    <Text style={s.link}>{low} nas compras</Text>
                    <Icon name="arrow-right" size={18} color={c.primary} />
                  </Pressable>
                )}
              </View>
            ) : undefined
          }
          ListFooterComponent={
            !home && !shopping && visible.length ? (
              <Text style={[s.small, s.center, { marginVertical: 16 }]}>
                Toca no nome para editar ou na quantidade para ajustar.
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            home ? undefined : loading ? (
              <ActivityIndicator color={c.primary} />
            ) : failed ? undefined : (
              <View style={v.empty}>
                {!searching && !shopping ? (
                  <Pantry />
                ) : (
                  <Icon
                    name={searching ? 'magnify' : 'basket-check-outline'}
                    size={56}
                    color={c.leaf}
                  />
                )}
                <Text style={[s.heading, s.center]}>
                  {searching
                    ? 'Sem resultados'
                    : shopping
                      ? 'Tudo em dia'
                      : 'O que tens em casa?'}
                </Text>
                <Text style={[s.body, s.center]}>
                  {searching
                    ? 'Experimenta outro nome ou local.'
                    : shopping
                      ? 'Adiciona artigos no inventário. Os que atingem o mínimo aparecem aqui automaticamente.'
                      : 'Adiciona um artigo e escolhe quando deve entrar na lista de compras.'}
                </Text>
                {searching ? (
                  <Button
                    secondary
                    label="Limpar pesquisa"
                    onPress={() => setQuery('')}
                  />
                ) : shopping ? (
                  <Button
                    secondary
                    label="Ver inventário"
                    onPress={() => switchTo(0)}
                  />
                ) : (
                  <Button
                    testID="add-item"
                    label="Adicionar artigo"
                    icon="plus"
                    onPress={add}
                    disabled={disabled}
                  />
                )}
              </View>
            )
          }
        />
      </View>
      <View style={v.nav}>
        {tabs.map(([label, icon], i) => (
          <Pressable
            key={label}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === i }}
            onPress={() => switchTo(i)}
            style={[s.grow, s.touch]}
          >
            <View style={[v.pill, i === tab && s.tint]}>
              <Icon
                name={icon}
                color={i === tab ? c.primary : c.muted}
                size={23}
              />
              {i === 1 && low > 0 && <Text style={v.badge}>{low}</Text>}
            </View>
            <Text
              style={[
                s.small,
                i === tab && { color: c.primary, fontWeight: '700' },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {editor && (
        <ItemEditor
          {...actions}
          editor={editor}
          local={local}
          disabled={disabled}
          message={message}
          close={() => setEditor(null)}
        />
      )}
    </SafeAreaView>
  );
}
const v = StyleSheet.create({
  frame: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  top: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  list: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 },
  caption: { minHeight: 44, borderBottomWidth: 1, borderColor: c.border },
  itemActions: { alignItems: 'flex-end', gap: 4 },
  counter: {
    backgroundColor: c.soft,
    borderRadius: 16,
    gap: 0,
    alignSelf: 'center',
  },
  flag: {
    alignSelf: 'flex-start',
    backgroundColor: c.warning,
    color: c.amber,
    fontSize: 12,
    fontWeight: '700',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  search: {
    backgroundColor: c.soft,
    borderRadius: 16,
    paddingLeft: 14,
    gap: 8,
  },
  input: { minHeight: 50, color: c.ink, fontSize: 16 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 20,
  },
  nav: {
    flexDirection: 'row',
    borderTopColor: c.border,
    borderTopWidth: 1,
    paddingVertical: 8,
  },
  pill: {
    minWidth: 64,
    minHeight: 32,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  badge: { color: c.amber, fontSize: 13, fontWeight: '700' },
});

