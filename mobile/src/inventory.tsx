import { WorkPanel, SwipeActions, type Panel } from './workflow-ui';
import {
  sortShopping,
  aisle,
  type Act,
  type Action,
  normalize,
  shoppingPlanForItem,
  shoppingRequestWithPhotos,
} from './workflows';
import * as Updates from 'expo-updates';
import {
  LocationChoices,
  locationIcon,
  SavedLocations,
  suggestLocation,
} from './location';
import { locationKey, places } from './places';
import { HouseLocations } from './house-locations';
import { ItemIcon } from './item-icon';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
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
import { Item, needsShopping, searchItems } from './domain';
import { ItemEditor, Editor, Operations, decimal } from './item-editor';
import { Button, Icon, Pantry, Tool } from './ui';
import { s, theme as c } from './theme';
import { planStockAddition, planStockConsumption } from './stock-consumption';
import type { ProductStock } from './product-stock';

const tabs = [
  ['Inventário', 'archive-outline'],
  ['Compras', 'basket-outline'],
  ['Casa', 'home-outline'],
] as const;
type Props = Operations & {
  items: Item[];
  act: Act;
  house: string;
  settings: React.ReactNode;
  section?: 0 | 1 | 2;
  navigate?: (tab: number) => void;
  addLocation: (name: string) => Promise<boolean>;
  notice?: React.ReactNode;
  disabled: boolean;
  loading?: boolean;
  message?: string;
  refresh?: () => void;
  local?: boolean;
  failed?: boolean;
  onScan?: (place: string) => void;
};
export function Inventory({
  items: all,
  act,
  house,
  settings,
  section,
  navigate,
  addLocation,
  notice,
  disabled: parentDisabled,
  loading = false,
  message,
  refresh,
  local = false,
  failed,
  onScan,
  ...actions
}: Props) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [last, setLast] = useState('');
  const shoppingInFlight = useRef(false);
  const archived = all.filter((i) => i.archived_at);
  const undo = archived.find((i) => i.id === last);
  const items = useMemo(
    () => all.filter((i) => !i.archived_at && !i.planned),
    [all],
  );
  async function archive(item: Item) {
    if (await actions.remove(item)) {
      setLast(item.id);
      return true;
    }
    return false;
  }
  async function addToShopping(plan: Action) {
    if (disabled || shoppingInFlight.current) return;
    shoppingInFlight.current = true;
    try {
      await act(plan);
    } finally {
      shoppingInFlight.current = false;
    }
  }
  const [internalTab, setInternalTab] = useState(0);
  const tab = section ?? internalTab;
  const setTab = navigate ?? setInternalTab;
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [adjustingStock, setAdjustingStock] = useState(false);
  const [stockChoice, setStockChoice] = useState<{
    item: Item;
    delta: number;
    products: ProductStock[];
  } | null>(null);
  const stockAdjustmentInFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const disabled = parentDisabled || adjustingStock;

  async function adjustStock(item: Item, delta: number): Promise<boolean> {
    if (parentDisabled || stockAdjustmentInFlight.current || stockChoice) return false;
    stockAdjustmentInFlight.current = true;
    setAdjustingStock(true);
    try {
      if (
        item.unit !== 'un' ||
        (delta > 0 && item.quantity !== 0) ||
        !actions.loadProducts ||
        !actions.adjustProduct
      )
        return await actions.adjust(item, delta);
      const products = await actions.loadProducts(item);
      if (!mounted.current) return false;
      const decision =
        delta < 0
          ? planStockConsumption(item, products, -delta)
          : planStockAddition(item, products, delta);
      switch (decision.kind) {
        case 'generic':
          return await actions.adjust(item, delta);
        case 'product':
          return await actions.adjustProduct(item, decision.product.barcode, delta);
        case 'choose':
          setEditor(null);
          setStockChoice({ item, delta, products: decision.products });
          break;
        case 'detail':
          Alert.alert('Escolhe as embalagens', 'Abre o detalhe do artigo para indicar as embalagens consumidas individualmente.');
          break;
        case 'refresh':
          Alert.alert('Verifica o stock', 'Atualiza os dados antes de repetir o ajuste.');
          break;
      }
    } catch {
      if (mounted.current)
        Alert.alert('Não foi possível ajustar o stock', 'Verifica a ligação e atualiza os dados antes de repetir.');
    } finally {
      stockAdjustmentInFlight.current = false;
      if (mounted.current) setAdjustingStock(false);
    }
    return false;
  }

  async function chooseProduct(product: ProductStock) {
    if (!stockChoice || parentDisabled || stockAdjustmentInFlight.current || !actions.adjustProduct) return;
    stockAdjustmentInFlight.current = true;
    setAdjustingStock(true);
    try {
      await actions.adjustProduct(stockChoice.item, product.barcode, stockChoice.delta);
    } catch {
      if (mounted.current)
        Alert.alert('Não foi possível ajustar o stock', 'Atualiza os dados antes de repetir.');
    } finally {
      stockAdjustmentInFlight.current = false;
      if (mounted.current) {
        setAdjustingStock(false);
        setStockChoice(null);
      }
    }
  }
  const { width, fontScale } = useWindowDimensions();
  const shopping = tab === 1,
    home = tab === 2;
  const [place, setPlace] = useState<string | null>(null);
  const shoppingRows = useMemo(() => {
    const manual = all
      .filter((i) => i.planned)
      .map((i) => shoppingRequestWithPhotos(i, all));
    return sortShopping([
      ...manual,
      ...items.filter(
        (i) =>
          needsShopping(i) &&
          !manual.some(
            (m) => i.unit === 'un' && normalize(m.name) === normalize(i.name),
          ),
      ),
    ]);
  }, [items, all]);
  const list = shopping ? shoppingRows : items;
  const saved = React.useContext(SavedLocations);
  const locations = useMemo(
    () => places(list, false, shopping ? [] : saved),
    [list, shopping, saved],
  );
  const activePlace =
    locations.find(
      (v) => place !== null && locationKey(v) === locationKey(place),
    ) ?? null;
  const low = shoppingRows.length;
  const visible = useMemo(
    () =>
      searchItems(list, query, shopping).filter(
        (i) =>
          activePlace === null ||
          locationKey(i.location) === locationKey(activePlace),
      ),
    [query, shopping, list, activePlace],
  );
  const searching = !!query.trim() || activePlace !== null;
  const add = () => setEditor({ mode: 'new', place: activePlace });
  const switchTo = (index: number) => {
    Keyboard.dismiss();
    setQuery('');
    setPlace(null);
    setTab(index);
  };
  const emptyLocation =
    !shopping && !!activePlace && !query.trim() && !visible.length;
  const pending = visible.filter(needsShopping).length;
  const header = (
    <View style={s.stack}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Abrir Casa · ' + house}
        onPress={() => switchTo(2)}
        style={[s.row, { gap: 6, alignSelf: 'flex-start', maxWidth: '100%' }]}
        hitSlop={6}
      >
        <Icon
          name={local ? 'cellphone' : 'home-outline'}
          color={c.primary}
          size={18}
        />
        <Text numberOfLines={1} style={[s.link, { flexShrink: 1 }]}>
          {house}
        </Text>
        {!home && <Icon name="chevron-right" size={18} color={c.primary} />}
      </Pressable>
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.title, s.grow]}>
          {tabs[tab][0]}
        </Text>
        {shopping && (
          <Tool
            icon="plus"
            solid
            label="Adicionar às compras"
            disabled={disabled}
            onPress={() => setPanel('plan')}
          />
        )}
        {!tab && onScan && (
          <View style={[s.tint, { borderRadius: 16 }]}>
            <Tool
              icon="barcode-scan"
              label="Ler código de barras"
              disabled={disabled}
              onPress={() => onScan(activePlace ?? '')}
            />
          </View>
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
    </View>
  );
  function renderItem({ item, index }: { item: Item; index: number }) {
    const lowStock = needsShopping(item);
    const count = decimal(item.quantity);
    const plan = shopping
      ? null
      : shoppingPlanForItem(
          item,
          all,
          item.location.trim() || suggestLocation(items, item.name),
        );
    const narrow =
      width < 350 ||
      fontScale > 1.45 ||
      count.length > 5 ||
      item.unit.length > 6;
    const edit = () =>
      item.planned ? setPanel(item) : setEditor({ mode: 'edit', item });
    const change = () =>
      item.planned
        ? setPanel(item)
        : setEditor({ mode: shopping ? 'buy' : 'adjust', item });
    return (
      <SwipeActions
        archive={shopping ? undefined : () => void archive(item)}
        addToShopping={plan ? () => void addToShopping(plan) : undefined}
        alreadyInShopping={!shopping && !plan}
        disabled={disabled}
      >
        {shopping && (!index || aisle(visible[index - 1]) !== aisle(item)) && (
          <Text style={[s.link, { paddingTop: 18 }]}>{aisle(item)}</Text>
        )}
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
              'Ver detalhes de ' +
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
              item.location +
              (!shopping && !plan ? ', nas compras' : '')
            }
            accessibilityActions={
              plan && !disabled
                ? [{ name: 'addToShopping', label: 'Adicionar às compras' }]
                : undefined
            }
            onAccessibilityAction={(event) => {
              if (
                event.nativeEvent.actionName === 'addToShopping' &&
                plan &&
                !disabled
              )
                void addToShopping(plan);
            }}
            disabled={disabled}
            onPress={edit}
            style={({ pressed }) => [
              s.row,
              !narrow && s.grow,
              pressed && s.faded,
            ]}
          >
            <ItemIcon autoLoad name={item.name} barcodes={item.barcodes} />
            <View style={[s.grow, { gap: 4 }]}>
              <Text style={s.name}>{item.name}</Text>
              <View style={[s.row, { gap: 4 }]}>
                <Icon
                  name={locationIcon(item.location)}
                  size={15}
                  color={c.muted}
                />
                <Text style={[s.small, s.grow]}>
                  {item.location || 'Sem local'}
                </Text>
                {!shopping && !plan && (
                  <Icon
                    name="basket-check-outline"
                    size={17}
                    color={c.primary}
                    accessible={false}
                  />
                )}
              </View>
              {shopping && !item.planned && (
                <Text style={s.small}>
                  Em casa · {count} {item.unit} · Mín. {decimal(item.minimum)}
                </Text>
              )}
              {lowStock && !shopping && (
                <Text
                  style={[
                    v.flag,
                    item.quantity === 0 && {
                      color: c.error,
                      backgroundColor: c.rose,
                    },
                  ]}
                >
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
            <View style={[s.row, v.counter]}>
              <Tool
                label={'Diminuir ' + item.name}
                icon="minus"
                disabled={disabled || item.quantity === 0}
                onPress={() =>
                  void adjustStock(item, -Math.min(1, item.quantity))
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
                onPress={() => void adjustStock(item, 1)}
              />
            </View>
          )}
        </View>
      </SwipeActions>
    );
  }
  return (
    <SafeAreaView style={s.screen}>
      <View style={v.frame}>
        <View style={v.top}>
          {header}
          {notice}
          {!home && (list.length > 0 || searching) && (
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
          {!home &&
            (locations.length > 1 || (!shopping && saved.length > 0)) && (
              <View style={s.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: activePlace === null }}
                  onPress={() => setPlace(null)}
                  style={s.touch}
                >
                  <Text style={activePlace === null ? s.link : s.label}>
                    Todos
                  </Text>
                </Pressable>
                <LocationChoices
                  options={locations}
                  value={activePlace}
                  choose={setPlace}
                />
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
              <View style={{ gap: 16 }}>
                <Button
                  label={'Artigos arquivados · ' + archived.length}
                  icon="archive-outline"
                  secondary
                  onPress={() => setPanel('archive')}
                />
                <HouseLocations
                  disabled={disabled}
                  items={items}
                  save={addLocation}
                  open={(n) => {
                    switchTo(0);
                    setPlace(n);
                  }}
                />
                {settings}
                <Text selectable style={s.small}>
                  Versão {Updates.runtimeVersion ?? 'local'} ·{' '}
                  {Updates.isEmbeddedLaunch
                    ? 'APK'
                    : 'Atualização ' +
                      (Updates.updateId?.slice(0, 8) ?? 'local')}
                </Text>
              </View>
            ) : visible.length ? (
              <View style={[s.row, v.caption]}>
                <Text style={[s.label, s.grow]}>
                  {visible.length} {visible.length === 1 ? 'artigo' : 'artigos'}
                </Text>
                {!shopping && pending > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    style={[s.row, s.touch]}
                    onPress={() => setTab(1)}
                  >
                    <Text style={s.link}>{pending} a repor</Text>
                    <Icon name="arrow-right" size={18} color={c.primary} />
                  </Pressable>
                )}
              </View>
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
                    name={
                      emptyLocation
                        ? locationIcon(activePlace ?? '')
                        : searching
                          ? 'magnify'
                          : 'basket-check-outline'
                    }
                    size={56}
                    color={c.leaf}
                  />
                )}
                <Text style={[s.heading, s.center]}>
                  {searching
                    ? emptyLocation
                      ? 'Local vazio'
                      : 'Sem resultados'
                    : shopping
                      ? 'Tudo em dia'
                      : 'O que tens em casa?'}
                </Text>
                <Text style={[s.body, s.center]}>
                  {searching
                    ? emptyLocation
                      ? 'Ainda não há artigos em ' + activePlace + '.'
                      : 'Experimenta outro nome ou local.'
                    : shopping
                      ? 'Quando um artigo atingir o mínimo, aparece aqui.'
                      : 'Adiciona um artigo e escolhe quando deve entrar na lista de compras.'}
                </Text>
                {emptyLocation ? (
                  <Button
                    label="Adicionar artigo"
                    icon="plus"
                    onPress={add}
                    disabled={disabled}
                  />
                ) : searching ? (
                  <Button
                    secondary
                    label="Limpar filtros"
                    onPress={() => switchTo(tab)}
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
      {undo && (
        <View style={[s.row, s.note]}>
          <Text style={[s.body, s.grow]} numberOfLines={1}>
            {undo.name} arquivado
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            style={s.touch}
            onPress={() =>
              void act({
                type: 'restore',
                id: undo.id,
                stamp: undo.archived_at!,
              })
            }
          >
            <Text style={s.link}>Desfazer</Text>
          </Pressable>
          <Tool icon="close" label="Dispensar" onPress={() => setLast('')} />
        </View>
      )}
      {panel && (
        <WorkPanel
          panel={panel}
          items={items}
          archived={archived}
          shoppingRows={shoppingRows}
          act={act}
          disabled={disabled}
          message={message}
          close={() => setPanel(null)}
        />
      )}
      {section === undefined && <View style={v.nav}>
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
                name={
                  i === tab ? (['archive', 'basket', 'home'] as const)[i] : icon
                }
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
      </View>}
      {stockChoice && (
        <Modal
          statusBarTranslucent
          animationType="slide"
          onRequestClose={() => { if (!disabled) setStockChoice(null); }}
        >
          <SafeAreaView style={s.screen}>
            <ScrollView contentContainerStyle={s.content}>
              <View style={s.row}>
                <Text accessibilityRole="header" style={[s.heading, s.grow]}>
                  {stockChoice.delta > 0
                    ? 'Qual foi a embalagem comprada?'
                    : 'Qual foi a embalagem consumida?'}
                </Text>
                <Tool icon="close" label="Cancelar" disabled={disabled} onPress={() => setStockChoice(null)} />
              </View>
              <Text style={s.body}>
                {stockChoice.item.name} · {stockChoice.delta > 0 ? 'Acrescentar' : 'Consumir'}{' '}
                {decimal(Math.abs(stockChoice.delta))} un
              </Text>
              {stockChoice.products.map((product) => (
                <Pressable
                  key={product.barcode}
                  accessibilityRole="button"
                  disabled={disabled}
                  onPress={() => void chooseProduct(product)}
                  style={({ pressed }) => [s.row, s.line, pressed && s.faded]}
                >
                  <ItemIcon autoLoad name={stockChoice.item.name} barcodes={[product.barcode]} />
                  <View style={s.grow}>
                    <Text style={s.name}>{product.brand || product.name || 'Embalagem'}</Text>
                    <Text style={s.small}>{[product.name, product.size, product.barcode].filter(Boolean).join(' · ')}</Text>
                    <Text style={s.body}>{product.count} un em stock</Text>
                  </View>
                  <Icon name="chevron-right" color={c.primary} size={22} />
                </Pressable>
              ))}
              {adjustingStock && <ActivityIndicator color={c.primary} />}
              <Button secondary label="Cancelar" disabled={disabled} onPress={() => setStockChoice(null)} />
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
      {editor && (
        <ItemEditor
          {...actions}
          adjust={adjustStock}
          remove={archive}
          act={act}
          items={items}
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
  counter: {
    backgroundColor: c.soft,
    borderRadius: 24,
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
  badge: {
    color: c.surface,
    backgroundColor: c.primary,
    minWidth: 20,
    textAlign: 'center',
    borderRadius: 10,
    paddingHorizontal: 4,
    lineHeight: 20,
    fontSize: 12,
    fontWeight: '700',
  },
});
