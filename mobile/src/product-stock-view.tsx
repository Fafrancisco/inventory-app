import { ItemIcon } from './item-icon';
import { rememberPhoto } from './product-photos';
import { Nutrition, ProductDetail, type Result } from './product-detail';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { Item } from './domain';
import type { ProductStock } from './product-stock';
import { lookupRating, type Rating } from './food-catalog';
import { s } from './theme';
import { Button, Tool } from './ui';

type Props = {
  item: Item;
  disabled: boolean;
  load: (item: Item) => Promise<ProductStock[]>;
  adjust: (item: Item, barcode: string, delta: number) => Promise<boolean>;
  onChanged: () => void;
  targets: Item[];
  move: (barcode: string, target: string) => Promise<boolean>;
};
export function ProductStockView({
  item,
  disabled,
  load,
  adjust,
  onChanged,
  targets,
  move,
}: Props) {
  const [moving, setMoving] = useState('');
  const [products, setProducts] = useState<ProductStock[] | null>(null);
  const [selected, setSelected] = useState<ProductStock | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!products) return;
    const controller = new AbortController();
    const store = (code: string, result: Result) => {
      if (!controller.signal.aborted)
        setResults((old) => ({ ...old, [code]: result }));
    };
    for (const { barcode } of [...products].sort((a, b) => b.count - a.count)) {
      void lookupRating(barcode, controller.signal)
        .then((data) => {
          rememberPhoto(barcode, data?.photo);
          store(barcode, data);
        })
        .catch((e) =>
          store(
            barcode,
            e instanceof Error && e.message.startsWith('Tenta novamente')
              ? e.message
              : 'Não foi possível consultar a ficha.',
          ),
        );
    }
    return () => controller.abort();
  }, [products, retry]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [actionError, setActionError] = useState(false);
  useEffect(() => {
    let active = true;
    load(item)
      .then((rows) => {
        if (active) setProducts(rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [item, load, attempt]);
  if (failed)
    return (
      <View style={s.stack}>
        <Text style={s.error}>
          Não foi possível carregar os produtos associados.
        </Text>
        <Button
          label="Tentar novamente"
          secondary
          onPress={() => {
            setFailed(false);
            setProducts(null);
            setAttempt((n) => n + 1);
          }}
        />
      </View>
    );
  if (!products) return <ActivityIndicator />;
  if (!products.length) return null;
  const known = products.reduce((sum, p) => sum + p.count, 0);
  const unknown = Math.max(
    0,
    Math.round((item.quantity - known) * 1000) / 1000,
  );
  async function change(product: ProductStock, delta: number) {
    if (busy) return;
    setBusy(true);
    setActionError(false);
    try {
      if (await adjust(item, product.barcode, delta)) onChanged();
      else setActionError(true);
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={s.stack}>
      <Text style={s.name}>Marcas e embalagens</Text>
      {actionError && (
        <Text accessibilityRole="alert" style={s.error}>
          Não foi possível ajustar o produto. Verifica a ligação e tenta
          novamente.
        </Text>
      )}
      <Text style={s.small}>
        Classificações por código de barras · Open Food Facts
      </Text>
      {[...products]
        .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand))
        .map((p) => (
          <View key={p.barcode} style={[s.note, { gap: 12 }]}>
            <View style={s.row}>
              <ItemIcon name={item.name} barcodes={[p.barcode]} />
              <View style={s.grow}>
                <Text style={s.name}>
                  {p.brand.trim() || 'Marca desconhecida'}
                </Text>
                <Text style={s.small}>
                  {[p.name, p.size].filter(Boolean).join(' · ')}
                </Text>
                <Text style={s.label}>
                  {p.count} {p.count === 1 ? 'embalagem' : 'embalagens'}
                </Text>
              </View>
              <Tool
                label={'Consumir ' + p.brand + ' ' + p.name + ' ' + p.size}
                icon="minus"
                disabled={disabled || busy || p.count === 0}
                onPress={() => void change(p, -1)}
              />
              <Tool
                label={'Adicionar ' + p.brand + ' ' + p.name + ' ' + p.size}
                icon="plus"
                disabled={disabled || busy || item.unit !== 'un'}
                onPress={() => void change(p, 1)}
              />
            </View>

            <Button
              secondary
              disabled={busy || disabled}
              label={
                moving === p.barcode
                  ? 'Cancelar alteração'
                  : 'Corrigir associação'
              }
              onPress={() => setMoving(moving === p.barcode ? '' : p.barcode)}
            />
            {moving === p.barcode && (
              <View style={s.stack}>
                <Text style={s.body}>
                  {targets.length
                    ? 'Transferir este código e todas as suas embalagens para'
                    : 'Cria outro artigo em unidades para transferir esta embalagem.'}
                </Text>
                {targets.map((t) => (
                  <Button
                    secondary
                    key={t.id}
                    disabled={busy || disabled}
                    label={t.name + ' · ' + t.location}
                    onPress={async () => {
                      setBusy(true);
                      try {
                        if (await move(p.barcode, t.id)) onChanged();
                        else setActionError(true);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                ))}
              </View>
            )}
            {results[p.barcode] === undefined ? (
              <ActivityIndicator />
            ) : typeof results[p.barcode] === 'string' ? (
              <Text style={s.small}>{String(results[p.barcode])}</Text>
            ) : (
              <Nutrition rating={results[p.barcode] as Rating | null} />
            )}
            <Button
              label={
                products.length > 1
                  ? 'Ver ficha e comparar'
                  : 'Ficha nutricional'
              }
              icon="chart-bar"
              secondary
              onPress={() => setSelected(p)}
            />
          </View>
        ))}
      {selected && (
        <ProductDetail
          product={selected}
          products={products}
          results={results}
          close={() => setSelected(null)}
          retry={() => {
            setResults({});
            setRetry((n) => n + 1);
          }}
        />
      )}
      {unknown > 0 && (
        <Text style={s.small}>
          {unknown}{' '}
          {unknown === 1
            ? 'unidade sem produto identificado'
            : 'unidades sem produto identificado'}
        </Text>
      )}
    </View>
  );
}
