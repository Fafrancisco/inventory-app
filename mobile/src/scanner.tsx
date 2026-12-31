import { LocationField, suggestLocation } from './location';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Switch,
  ActivityIndicator,
  Modal,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { buildCatalogue, inferName, type Association } from './article-match';
import { DEFAULT_MINIMUM, type Item } from './domain';
import { lookupFood, verifiedLabels, type FoodProduct } from './food-catalog';
import type { ScannedProduct } from './storage';
import { Button, ErrorText, Field, Tool } from './ui';
import { s, theme as c } from './theme';
import { rememberPhoto } from './product-photos';
import { ItemIcon } from './item-icon';

export function Scanner({
  items,
  place,
  loadHistory,
  close,
  save,
  find,
  allowCreate = true,
  restore,
}: {
  items: Item[];
  place: string;
  loadHistory: (signal: AbortSignal) => Promise<Association[]>;
  close: () => void;
  save: (product: ScannedProduct, item: Item | null) => Promise<boolean>;
  find: (barcode: string) => Promise<ScannedProduct | null>;
  allowCreate?: boolean;
  restore?: (product: ScannedProduct) => Promise<boolean>;
}) {
  const [chosenLocation, setLocation] = useState<string | null>(null);
  const [permission, request] = useCameraPermissions();
  const [code, setCode] = useState(''),
    [product, setProduct] = useState<FoodProduct | null>(null),
    [choice, setChoice] = useState<{ id: string; name: string } | null>(null),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [torch, setTorch] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(false);
  const [continuous, setContinuous] = useState(true);
  const [total, setTotal] = useState(0);
  const lastScan = useRef({ barcode: '', at: 0 });
  function completed(at: number) {
    setSaved(true);
    setTotal((n) => n + 1);
    lastScan.current = { barcode: product?.barcode ?? '', at };
    if (continuous && permission?.granted) setScanning(true);
  }
  const [saved, setSaved] = useState(false);
  const [associated, setAssociated] = useState(false);
  const [archived, setArchived] = useState<ScannedProduct | null>(null);
  const [history, setHistory] = useState<Association[] | null>([]);
  const suggestArticle = useMemo(
    () => buildCatalogue(items, history ?? []),
    [items, history],
  );
  const suggestion =
    product && !choice && !associated ? suggestArticle(product) : null;
  const explicitNameField =
    manual &&
    !choice &&
    !editing &&
    product &&
    !inferName({ ...product, name: '' });
  const selection = choice?.id ?? suggestion?.item?.id ?? '';
  const newName =
    choice?.name ??
    (allowCreate && !selection && !suggestion?.ambiguous
      ? (suggestion?.name ?? '')
      : '');
  const location =
    chosenLocation ??
    suggestLocation(
      items,
      newName || product?.name || '',
      place,
      choice ? '' : product?.name,
    );
  const target = items.find(
    (item) => item.id === selection && item.unit === 'un',
  );
  const showOptions = !associated && (editing || (!target && !newName));
  const saving = useRef(false);
  const locked = useRef(false),
    abort = useRef<AbortController | null>(null);
  useEffect(() => {
    let active = true;
    void request()
      .then((result) => {
        if (!active) return;
        if (result.granted) setScanning(true);
        else setError('Permite o acesso à câmara ou escreve o código abaixo.');
      })
      .catch(() => {
        if (active)
          setError('Não foi possível abrir a câmara. Escreve o código abaixo.');
      });
    return () => {
      active = false;
      abort.current?.abort();
    };
  }, [request]);
  async function lookup(value: string) {
    if (locked.current) return;
    locked.current = true;
    setTorch(false);
    setLocation(null);
    setScanning(false);
    setBusy(true);
    setError('');
    setProduct(null);
    setHistory([]);
    setChoice(null);
    setEditing(false);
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
        setChoice({ id: known.itemId, name: '' });
        return;
      }
      abort.current = new AbortController();
      const controller = abort.current;
      const timer = setTimeout(() => controller.abort(), 12000);
      const [catalogue, previous] = await Promise.allSettled([
        lookupFood(barcode, controller.signal),
        loadHistory(controller.signal),
      ]);
      clearTimeout(timer);
      setHistory(previous.status === 'fulfilled' ? previous.value : null);
      const fallback = verifiedLabels.get(barcode);
      if (catalogue.status === 'rejected' && !fallback) throw catalogue.reason;
      const catalogProduct: FoodProduct =
        catalogue.status === 'fulfilled' && catalogue.value.status === 'found'
          ? catalogue.value.product
          : { barcode, name: '', brand: '', quantity: '' };
      if (fallback && !inferName(catalogProduct)) {
        catalogProduct.genericName = fallback.genericName;
        catalogProduct.brand ||= fallback.brand;
        catalogProduct.quantity ||= fallback.quantity;
      }
      setManual(!catalogProduct.name || !inferName(catalogProduct));
      rememberPhoto(barcode, catalogProduct.photo);
      setProduct(catalogProduct);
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
    if ((selection || associated) && !target) {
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
      : {
          id,
          name,
          quantity: 0,
          minimum: DEFAULT_MINIMUM,
          unit: 'un',
          location: location.trim(),
        };
    setBusy(true);
    try {
      if (
        await save(
          {
            barcode: product.barcode,
            name: product.name.trim() || name || target?.name || 'Produto',
            brand: product.brand,
            size: product.quantity,
            itemId: id,
          },
          item,
        )
      ) {
        setProduct(null);
        setCode('');
        setChoice(null);
        setError('');
        completed(Date.now());
      } else {
        saving.current = false;
        setError(
          'Não foi possível guardar. Confirma que o artigo usa unidades.',
        );
      }
    } catch {
      saving.current = false;
      setError(
        'Não foi possível guardar. Verifica o inventário antes de repetir.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.screen}>
        <ScrollView
          key={scanning ? 'camera' : product ? 'product' : 'code'}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.content}
        >
          <View style={s.row}>
            <Text style={[s.heading, s.grow]}>
              {scanning
                ? 'Ler código de barras'
                : product
                  ? 'Confirmar produto'
                  : 'Adicionar por código'}
            </Text>
            <Tool icon="close" label="Fechar" onPress={close} />
          </View>
          <View style={s.row}>
            <Text style={[s.label, s.grow]}>
              Scan contínuo{total ? ' · ' + total + ' adicionadas' : ''}
            </Text>
            <Switch
              accessibilityLabel="Scan contínuo"
              value={continuous}
              onValueChange={setContinuous}
            />
          </View>
          {saved && !scanning && (
            <View style={[s.note, { backgroundColor: c.highlight }]}>
              <Text accessibilityLiveRegion="polite" style={s.link}>
                ✓ Embalagem adicionada ao inventário
              </Text>
            </View>
          )}
          {!scanning && !product && !busy && (
            <>
              <Text style={s.body}>
                Digitaliza ou escreve o código de barras e confirma o artigo.
              </Text>
              <Button
                label={saved ? 'Ler outra embalagem' : 'Abrir câmara'}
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
                  setChoice(null);
                  setEditing(false);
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
              <View
                style={{
                  borderRadius: 24,
                  overflow: 'hidden',
                  backgroundColor: c.ink,
                }}
              >
                <CameraView
                  onMountError={() => {
                    setScanning(false);
                    setError(
                      'Não foi possível abrir a câmara. Escreve o código abaixo.',
                    );
                  }}
                  style={{ height: 260, width: '100%' }}
                  enableTorch={torch}
                  facing="back"
                  barcodeScannerSettings={{
                    barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
                  }}
                  onBarcodeScanned={({ data }) => {
                    if (
                      data === lastScan.current.barcode &&
                      Date.now() - lastScan.current.at < 2200
                    )
                      return;
                    void lookup(data);
                  }}
                />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: 72,
                    bottom: 72,
                    left: 20,
                    right: 20,
                    borderWidth: 2,
                    borderColor: c.surface,
                    borderRadius: 18,
                    justifyContent: 'center',
                    paddingHorizontal: 10,
                  }}
                >
                  <View style={{ height: 2, backgroundColor: '#75F3C1' }} />
                </View>
              </View>
              <Text style={[s.body, s.center]}>
                Alinha as barras com a linha verde.
              </Text>
              <Button
                icon={torch ? 'flashlight-off' : 'flashlight'}
                secondary
                label={torch ? 'Desligar lanterna' : 'Ligar lanterna'}
                onPress={() => setTorch(!torch)}
              />
              <Button
                icon="keyboard-outline"
                label="Escrever código"
                secondary
                onPress={() => {
                  setScanning(false);
                  setTorch(false);
                }}
              />
            </>
          )}
          {busy && (
            <View style={s.stack}>
              <ActivityIndicator color={c.primary} />
              <Text accessibilityLiveRegion="polite" style={[s.body, s.center]}>
                {product ? 'A guardar…' : 'A procurar o produto…'}
              </Text>
            </View>
          )}
          <ErrorText message={error} />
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
                <View style={s.row}>
                  <ItemIcon
                    autoLoad={associated}
                    name={product.name}
                    barcodes={[product.barcode]}
                  />
                  <Text style={[s.name, s.grow]}>
                    {product.name || target?.name || newName || 'Código lido'}
                  </Text>
                  <Tool
                    label="Voltar ao código"
                    icon="pencil-outline"
                    disabled={busy}
                    onPress={() => {
                      setProduct(null);
                      setError('');
                      setChoice(null);
                      setAssociated(false);
                      setArchived(null);
                      setEditing(false);
                    }}
                  />
                </View>
                <Text style={s.body}>
                  {[product.brand, product.quantity, product.barcode]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {!manual && !associated && (
                  <Text style={s.small}>Dados do Open Food Facts</Text>
                )}
              </View>
              {manual && (
                <>
                  {!suggestion && !choice && (
                    <Text style={s.body}>
                      Escolhe um artigo abaixo ou escreve o nome uma vez. A
                      próxima leitura deste código será automática.
                    </Text>
                  )}
                  {explicitNameField && allowCreate && (
                    <Field
                      label="Nome do artigo"
                      value={product.name}
                      maxLength={150}
                      placeholder="Ex. Arroz agulha"
                      onChangeText={(name) => setProduct({ ...product, name })}
                    />
                  )}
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
                          completed(Date.now());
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
                  <Text style={s.heading}>
                    {target
                      ? 'Adicionar a'
                      : newName
                        ? 'Artigo sugerido'
                        : 'Escolher artigo'}
                  </Text>
                  {history === null && (
                    <Text style={s.small}>
                      Histórico indisponível. Confirma o artigo.
                    </Text>
                  )}
                  {suggestion?.ambiguous ? (
                    <Text style={s.small}>
                      Há várias correspondências. Escolhe o artigo.
                    </Text>
                  ) : suggestion?.confirmed ? (
                    <Text style={s.small}>
                      Sugerido pelas associações anteriores
                    </Text>
                  ) : null}
                  {target ? (
                    <View style={s.note}>
                      <Text style={s.name}>{target.name}</Text>
                      <Text style={s.body}>
                        {target.location ||
                          'Sem local · define o local na ficha do artigo'}
                      </Text>
                      <Text style={s.body}>
                        {target.quantity} → {target.quantity + 1} un
                      </Text>
                    </View>
                  ) : newName && !showOptions ? (
                    <View style={[s.note, s.row]}>
                      <ItemIcon name={newName} />
                      <View style={s.grow}>
                        <Text style={s.name}>{newName}</Text>
                        <Text style={s.small}>
                          Será criado com a primeira embalagem
                        </Text>
                      </View>
                    </View>
                  ) : null}
                  {!associated && !showOptions && (
                    <Button
                      secondary
                      label="Alterar artigo"
                      onPress={() => setEditing(true)}
                    />
                  )}
                  {showOptions && (
                    <>
                      {allowCreate && !explicitNameField && (
                        <Field
                          label="Novo artigo"
                          value={newName}
                          maxLength={150}
                          onChangeText={(name) => {
                            setEditing(true);
                            setChoice({ id: '', name });
                          }}
                          placeholder="Ex. Arroz agulha"
                        />
                      )}
                      {items
                        .filter((i) => i.unit === 'un')
                        .sort(
                          (a, b) =>
                            Number(!!suggestion?.candidates?.has(b.id)) -
                            Number(!!suggestion?.candidates?.has(a.id)),
                        )
                        .map((i) => (
                          <Button
                            key={i.id}
                            label={
                              (selection === i.id ? '✓ ' : '') +
                              i.name +
                              ' · ' +
                              (i.location || 'Sem local')
                            }
                            secondary
                            onPress={() => {
                              setChoice({ id: i.id, name: '' });
                              setEditing(false);
                            }}
                          />
                        ))}
                    </>
                  )}
                  {!target && allowCreate && (
                    <LocationField
                      suggested={chosenLocation === null}
                      items={items}
                      value={location}
                      choose={setLocation}
                    />
                  )}
                  <Button
                    label={
                      target
                        ? 'Adicionar uma embalagem'
                        : 'Criar artigo e adicionar'
                    }
                    disabled={
                      busy || (!target && (!newName.trim() || !location.trim()))
                    }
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
