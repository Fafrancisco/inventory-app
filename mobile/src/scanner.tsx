import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Item } from './domain';
import { lookupFood, type FoodProduct } from './food-catalog';
import type { ScannedProduct } from './storage';
import { Button, ErrorText, Field, Tool } from './ui';
import { s } from './theme';

export function Scanner({
  items,
  close,
  save,
  find,
  allowCreate = true,
  restore,
}: {
  items: Item[];
  close: () => void;
  save: (product: ScannedProduct, item: Item | null) => Promise<boolean>;
  find: (barcode: string) => Promise<ScannedProduct | null>;
  allowCreate?: boolean;
  restore?: (product: ScannedProduct) => Promise<boolean>;
}) {
  const [permission, request] = useCameraPermissions();
  const [code, setCode] = useState(''),
    [product, setProduct] = useState<FoodProduct | null>(null),
    [selection, setSelection] = useState(''),
    [newName, setNewName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(false);
  const [saved, setSaved] = useState(false);
  const [associated, setAssociated] = useState(false);
  const [archived, setArchived] = useState<ScannedProduct | null>(null);
  const saving = useRef(false);
  const locked = useRef(false),
    abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function lookup(value: string) {
    if (locked.current) return;
    locked.current = true;
    setScanning(false);
    setBusy(true);
    setError('');
    setProduct(null);
    setSelection('');
    setManual(false);
    setSaved(false);
    setAssociated(false);
    setArchived(null);
    saving.current = false;
    try {
      const barcode = value.trim();
      if (!/^\d{8,14}$/.test(barcode))
        throw new Error('Indica um código com 8 a 14 algarismos.');
      setCode(barcode);
      const known = await find(barcode);
      if (known) {
        setAssociated(true);
        if (known.archived) setArchived(known);
        setProduct({
          barcode,
          name: known.name,
          brand: known.brand,
          quantity: known.size,
        });
        setSelection(known.itemId);
        return;
      }
      abort.current = new AbortController();
      const result = await lookupFood(barcode, abort.current.signal);
      setManual(result.status === 'not-found');
      setProduct(
        result.status === 'found'
          ? result.product
          : { barcode, name: '', brand: '', quantity: '' },
      );
      if (result.status === 'not-found')
        setError(
          'Produto não encontrado. Podes identificar o artigo manualmente.',
        );
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError'))
        setError(
          e instanceof Error
            ? e.message
            : 'Não foi possível consultar o catálogo.',
        );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function register() {
    if (!product || saving.current) return;
    saving.current = true;
    const name = newName.trim();
    const target = selection ? items.find((i) => i.id === selection) : null;
    if (associated && !target) {
      setError('O artigo associado já não está disponível.');
      saving.current = false;
      return;
    }
    if (!target && !name) {
      setError(
        'Escolhe um artigo existente ou indica o nome de um novo artigo.',
      );
      saving.current = false;
      return;
    }
    const id =
      target?.id ??
      String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    const item: Item | null = target
      ? null
      : { id, name, quantity: 0, minimum: 1, unit: 'un', location: '' };
    if (
      await save(
        {
          barcode: product.barcode,
          name: product.name || name || target?.name || 'Produto',
          brand: product.brand,
          size: product.quantity,
          itemId: id,
        },
        item,
      )
    ) {
      setProduct(null);
      setCode('');
      setSelection('');
      setNewName('');
      setError('');
      setSaved(true);
    } else {
      saving.current = false;
      setError('Não foi possível guardar. Confirma que o artigo usa unidades.');
    }
  }
  return (
    <Modal animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.screen}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.content}
        >
          <View style={s.row}>
            <Text style={[s.heading, s.grow]}>Adicionar por código</Text>
            <Tool icon="close" label="Fechar" onPress={close} />
          </View>
          {!scanning && (
            <>
              <Text style={s.body}>
                Digitaliza ou escreve o código de barras. Na primeira vez,
                escolhe o artigo a que pertence.
              </Text>
              <Button
                label="Abrir câmara"
                disabled={busy}
                icon="barcode-scan"
                onPress={() => {
                  setError('');
                  if (permission?.granted) setScanning(true);
                  else
                    void request()
                      .then((p) => {
                        if (p.granted) setScanning(true);
                        else
                          setError(
                            'Permite o acesso à câmara ou escreve o código abaixo.',
                          );
                      })
                      .catch(() =>
                        setError(
                          'Não foi possível abrir a câmara. Escreve o código abaixo.',
                        ),
                      );
                }}
              />
              <Field
                label="Código de barras"
                keyboardType="number-pad"
                editable={!busy}
                value={code}
                onChangeText={(value) => {
                  setCode(value);
                  setProduct(null);
                  setSelection('');
                  setError('');
                  setSaved(false);
                  setAssociated(false);
                  setArchived(null);
                }}
              />
              <Button
                label="Procurar"
                secondary
                disabled={busy}
                onPress={() => void lookup(code)}
              />
            </>
          )}
          {scanning && (
            <>
              <CameraView
                onMountError={() => {
                  setScanning(false);
                  setError(
                    'Não foi possível abrir a câmara. Escreve o código abaixo.',
                  );
                }}
                style={{ height: 260, width: '100%' }}
                facing="back"
                barcodeScannerSettings={{
                  barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
                }}
                onBarcodeScanned={({ data }) => void lookup(data)}
              />
              <Button
                label="Cancelar câmara"
                secondary
                onPress={() => setScanning(false)}
              />
            </>
          )}
          {busy && <ActivityIndicator />}
          <ErrorText message={error} />
          {saved && (
            <Text accessibilityLiveRegion="polite" style={s.body}>
              Embalagem adicionada ao inventário.
            </Text>
          )}
          {!product && !busy && /^\d{8,14}$/.test(code) && !!error && (
            <Button
              label="Identificar manualmente"
              secondary
              onPress={() => {
                setError('');
                setManual(true);
                setProduct({
                  barcode: code,
                  name: '',
                  brand: '',
                  quantity: '',
                });
              }}
            />
          )}
          {product && (
            <>
              <View style={s.note}>
                <Text style={s.name}>{product.name || 'Produto sem nome'}</Text>
                <Text style={s.body}>
                  {[product.brand, product.quantity, product.barcode]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {!manual && (
                  <Text style={s.small}>Dados do Open Food Facts</Text>
                )}
              </View>
              {manual && (
                <>
                  <Field
                    label="Nome do produto"
                    value={product.name}
                    maxLength={150}
                    onChangeText={(name) => setProduct({ ...product, name })}
                  />
                  <Field
                    label="Marca (opcional)"
                    value={product.brand}
                    maxLength={100}
                    onChangeText={(brand) => setProduct({ ...product, brand })}
                  />
                  <Field
                    label="Formato (opcional)"
                    value={product.quantity}
                    maxLength={40}
                    onChangeText={(quantity) =>
                      setProduct({ ...product, quantity })
                    }
                  />
                </>
              )}
              {archived && restore && (
                <View style={s.note}>
                  <Text style={s.name}>
                    Artigo arquivado · {archived.articleName}
                  </Text>
                  <Text style={s.body}>
                    Podes restaurar este artigo e adicionar uma embalagem.
                  </Text>
                  <Button
                    label="Restaurar e adicionar"
                    disabled={busy}
                    onPress={async () => {
                      if (saving.current) return;
                      saving.current = true;
                      setBusy(true);
                      try {
                        if (await restore(archived)) {
                          setProduct(null);
                          setArchived(null);
                          setCode('');
                          setSaved(true);
                        } else
                          setError(
                            'Não foi possível restaurar. Verifica o estado da operação.',
                          );
                      } finally {
                        saving.current = false;
                        setBusy(false);
                      }
                    }}
                  />
                </View>
              )}
              {!archived && (
                <>
                  <Text style={s.heading}>Adicionar a</Text>
                  {associated && (
                    <Text style={s.small}>
                      Este produto já está associado ao artigo selecionado.
                    </Text>
                  )}
                  {items
                    .filter((i) => i.unit === 'un')
                    .map((i) => (
                      <Button
                        key={i.id}
                        label={(selection === i.id ? '✓ ' : '') + i.name}
                        secondary
                        disabled={associated && selection !== i.id}
                        onPress={() => {
                          setSelection(i.id);
                          setNewName('');
                        }}
                      />
                    ))}
                  {allowCreate && !associated && (
                    <Field
                      label="Ou criar artigo"
                      value={newName}
                      maxLength={150}
                      onChangeText={(v) => {
                        setNewName(v);
                        setSelection('');
                      }}
                      placeholder="Ex. Arroz agulha"
                    />
                  )}
                  {!allowCreate && (
                    <Text style={s.small}>
                      Para associar a um novo artigo, cria-o primeiro no
                      inventário com a unidade un.
                    </Text>
                  )}
                  <Button
                    label="Adicionar uma embalagem"
                    onPress={() => void register()}
                  />
                </>
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
