import { SavedLocations } from './src/location';
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Item } from './src/domain';
import {
  archiveItem,
  localLocations,
  saveLocation,
  workflow,
  restoreScan,
  initialize,
  loadItems,
  saveItem,
  initializeScannedProducts,
  addScannedProduct,
  findScannedProduct,
  localAssociations,
  listProductsWithStock,
  adjustProductStock,
  adjustLocalItem,
  type ScannedProduct,
} from './src/storage';
import { Scanner } from './src/scanner';
import { SharedApp } from './src/shared-app';
import { Inventory } from './src/inventory';
import { Button, ErrorText } from './src/ui';
import { s } from './src/theme';

function Local({ onShared }: { onShared: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [locations, setLocations] = useState<string[]>([]);
  const [scanner, setScanner] = useState<string | null>(null);
  async function run(task: () => void) {
    try {
      task();
      setItems(loadItems());
      setLocations(localLocations());
      setReady(true);
      setError('');
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      if (message === 'Escolhe o produto que consumiste.')
        setError('Toca no nome do artigo para escolher o produto consumido.');
      else if (
        message ===
        'Não é possível alterar a unidade enquanto existem embalagens identificadas.'
      )
        setError(message);
      else
        setError(
          'Não foi possível aceder aos dados neste dispositivo. Tenta novamente.',
        );
      return false;
    }
  }
  useEffect(() => {
    const start = setTimeout(
      () =>
        void run(() => {
          initialize();
          initializeScannedProducts();
        }),
      0,
    );
    return () => clearTimeout(start);
  }, []);
  return (
    <SavedLocations.Provider value={locations}>
      <Inventory
        addLocation={(name) => run(() => saveLocation(name))}
        onScan={setScanner}
        local
        act={(a) => run(() => workflow(a))}
        house="Neste dispositivo"
        items={items}
        disabled={!ready}
        failed={!ready}
        message={error}
        notice={
          <>
            <ErrorText message={error} />
            {!ready && !!error && (
              <Button
                label="Tentar novamente"
                onPress={() =>
                  void run(() => {
                    initialize();
                    initializeScannedProducts();
                  })
                }
              />
            )}
          </>
        }
        save={(item) =>
          run(() =>
            saveItem({
              ...item,
              id:
                item.id ||
                String(Date.now()) + '-' + Math.random().toString(36).slice(2),
            }),
          )
        }
        loadProducts={async (item) => listProductsWithStock(item.id)}
        adjustProduct={(item, barcode, delta) =>
          run(() => adjustProductStock(item.id, barcode, delta))
        }
        adjust={(item, delta) => run(() => adjustLocalItem(item, delta))}
        remove={(item) => run(() => archiveItem(item.id))}
        settings={
          <>
            <Text style={s.heading}>Inventário local</Text>
            <Text style={s.body}>
              Os artigos ficam neste dispositivo. Se entrares numa casa
              partilhada, o inventário local continua separado.
            </Text>
            <Button label="Voltar ao início" secondary onPress={onShared} />
          </>
        }
      />
      {scanner !== null && (
        <Scanner
          place={scanner}
          loadHistory={localAssociations}
          items={items.filter((i) => !i.archived_at && !i.planned)}
          restore={(p) => run(() => restoreScan(p))}
          close={() => setScanner(null)}
          find={async (barcode) => findScannedProduct(barcode)}
          save={async (product: ScannedProduct, item: Item | null) => {
            try {
              addScannedProduct(product, item);
              setItems(loadItems());
              return true;
            } catch {
              return false;
            }
          }}
        />
      )}
    </SavedLocations.Provider>
  );
}
export default function App() {
  const [local, setLocal] = useState(false);
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {local ? (
        <Local onShared={() => setLocal(false)} />
      ) : (
        <SharedApp onLocal={() => setLocal(true)} />
      )}
    </SafeAreaProvider>
  );
}
