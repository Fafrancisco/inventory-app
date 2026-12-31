import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Item } from './src/domain';
import {
  deleteItem,
  initialize,
  loadItems,
  saveItem,
  initializeScannedProducts,
  addScannedProduct,
  findScannedProduct,
  listProductsWithStock,
  adjustProductStock,
  adjustLocalItem,
  setLocalShopping,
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
  const [scanner, setScanner] = useState(false);
  async function run(task: () => void) {
    try {
      task();
      setItems(loadItems());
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
    void run(() => {
      initialize();
      initializeScannedProducts();
    });
  }, []);
  return (
    <>
      <Inventory
        onScan={() => setScanner(true)}
        local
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
        setShopping={(item, selected, purchase = 0) =>
          run(() => setLocalShopping(item.id, selected, purchase))
        }
        remove={(item) => run(() => deleteItem(item.id))}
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
      {scanner && (
        <Scanner
          items={items}
          close={() => setScanner(false)}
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
    </>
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

