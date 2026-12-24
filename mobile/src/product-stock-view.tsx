import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { Item } from './domain';
import type { ProductStock } from './product-stock';
import { s } from './theme';
import { Button, Tool } from './ui';

type Props = {
  item: Item;
  disabled: boolean;
  load: (item: Item) => Promise<ProductStock[]>;
  adjust: (item: Item, barcode: string, delta: number) => Promise<boolean>;
  onChanged: () => void;
};
export function ProductStockView({
  item,
  disabled,
  load,
  adjust,
  onChanged,
}: Props) {
  const [products, setProducts] = useState<ProductStock[] | null>(null);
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
    // Item id defines the detail screen lifetime; changes close it.
  }, [item.id, attempt]);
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
    <View style={s.note}>
      <Text style={s.name}>Produtos associados</Text>
      {actionError && (
        <Text accessibilityRole="alert" style={s.error}>
          Não foi possível ajustar o produto. Verifica a ligação e tenta
          novamente.
        </Text>
      )}
      <Text style={s.small}>
        Escolhe o produto consumido para manter as quantidades por marca certas.
      </Text>
      {products.map((p) => (
        <View key={p.barcode} style={[s.row, s.line]}>
          <View style={s.grow}>
            <Text style={s.label}>{p.name}</Text>
            <Text style={s.small}>
              {[p.brand, p.size].filter(Boolean).join(' · ') || p.barcode}
            </Text>
            <Text style={s.small}>
              {p.count} {p.count === 1 ? 'embalagem' : 'embalagens'}
            </Text>
          </View>
          <Tool
            label={'Consumir ' + p.name}
            icon="minus"
            disabled={disabled || busy || p.count === 0}
            onPress={() => void change(p, -1)}
          />
          <Tool
            label={'Adicionar ' + p.name}
            icon="plus"
            disabled={disabled || busy || item.unit !== 'un'}
            onPress={() => void change(p, 1)}
          />
        </View>
      ))}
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
