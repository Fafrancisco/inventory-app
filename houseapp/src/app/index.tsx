import { Banks } from '../money/Banks';
import { useBasket, requestAction } from '../basket';
import { Overview, Heading } from '../Overview';
import { skyline } from '../skyline';
import { openLedger, givenName } from '../google';
import { example, ledger } from '../money/book';
import { useNavigationMemory } from '../access';
import { theme as c } from '../inventory/theme';
import { Tool } from '../controls';
import { ItemIcon } from '../inventory/item-icon';
import type { Item } from '../inventory/domain';
import { Pressable, AppState } from 'react-native';
import { UI } from '../controls';
import { currentWorkspace } from '../google';
import { summary } from '../counts';
import { useRevision } from '../refresh';
import { Account } from '../access';
import { profile } from '../profile';
import mark from '../../lab.png';
import { router, useFocusEffect } from 'expo-router';
import { useState, useCallback } from 'react';
import { Image, Text, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import {
  initialize,
  initializeScannedProducts,
  loadItems,
} from '../inventory/storage';
import {
  normalize,
  sortShopping,
  shoppingRequestWithPhotos,
} from '../inventory/workflows';
import { needsShopping } from '../inventory/domain';
import { s } from '../inventory/theme';

export default function Home() {
  const [personal, togglePersonal] = useState(false);
  const memory = useNavigationMemory();
  const [name, setName] = useState(''),
    [panel, setPanel] = useState(''),
    [list, setList] = useState<Item[]>([]),
    [low, setLow] = useState<Item[]>([]);
  const cart = useBasket(list);
  const [book, setBook] = useState<ReturnType<typeof ledger> | null>(null),
    [failed, fail] = useState(false),
    [covered, cover] = useState(false);
  const demo = profile() === 'demo';
  const revision = useRevision();
  const [counts, setCounts] = useState<number[]>([]);
  const [cached, setCached] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const lease = currentWorkspace();
      setCached(false);
      cover(false);
      fail(false);
      const blur = AppState.addEventListener('blur', () => cover(true)),
        focus = AppState.addEventListener('focus', () => cover(false));
      let port: ReturnType<typeof openLedger> | undefined;
      if (profile() === 'demo') {
        setBook(ledger(example()));
        setName('Miguel');
      } else {
        void givenName(profile())
          .then((value) => {
            if (active) setName(value);
          })
          .catch(() => {});
        try {
          port = openLedger(profile());
          void port
            .preview()
            .then((reply) => {
              if (active && lease?.isCurrent()) setBook(ledger(reply.events));
            })
            .catch(() => {
              if (active) fail(true);
            });
        } catch {
          fail(true);
        }
      }
      try {
        initialize();
        initializeScannedProducts();
        const items = loadItems().filter((i) => !i.archived_at);
        const manual = new Set(
          items.filter((i) => i.planned).map((i) => normalize(i.name)),
        );
        const listed = items.filter(
          (i) =>
            i.planned ||
            (needsShopping(i) &&
              !(i.unit === 'un' && manual.has(normalize(i.name)))),
        );
        const result = [items.filter((i) => !i.planned).length, listed.length];
        setCounts(result);
        setList(
          sortShopping(
            listed.map((item) => shoppingRequestWithPhotos(item, items)),
          ),
        );
        setLow(items.filter((x) => !x.planned && needsShopping(x)));
        if (lease)
          void summary(lease)
            .then((c) => c.write(result))
            .catch(() => {});
      } catch {
        setCounts([]);
        setList([]);
        setLow([]);
        if (lease)
          void summary(lease)
            .then((c) => c.read())
            .then((hit) => {
              if (active && lease.isCurrent() && hit.kind === 'hit') {
                setCounts(hit.value);
                setCached(true);
              }
            })
            .catch(() => {});
      }
      return () => {
        active = false;
        togglePersonal(false);
        port?.dispose();
        blur.remove();
        focus.remove();
        setBook(null);
        setPanel('');
        setName('');
      };
    }, [revision]),
  );
  function finance(page: string) {
    memory.wallet(page);
    router.navigate('/finance');
  }
  function open(action: string) {
    requestAction(action);
    router.navigate(action === 'plan' ? '/shopping' : '/inventory');
  }
  const date = new Date().toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const rows = (items: Item[], shop: boolean) =>
    items.slice(0, 4).map((x) => (
      <Pressable
        accessibilityRole={shop ? 'checkbox' : 'button'}
        accessibilityState={shop ? { checked: cart.marked(x) } : undefined}
        key={x.id}
        onPress={() => (shop ? cart.toggle(x) : open('low'))}
        style={[s.row, { minHeight: 54 }]}
      >
        <ItemIcon name={x.name} barcodes={x.barcodes} />
        <View style={s.grow}>
          <Text style={s.label}>{x.name}</Text>
          <Text style={s.small}>{x.location || 'Sem local'}</Text>
        </View>
        {shop ? (
          <Icon
            size={26}
            color={c.primary}
            name={
              cart.marked(x)
                ? 'checkbox-marked-circle'
                : 'checkbox-blank-circle-outline'
            }
          />
        ) : (
          <Text
            style={{ color: x.quantity ? c.amber : c.error, fontWeight: '700' }}
          >
            {x.quantity ? x.quantity + ' ' + x.unit : 'Esgotado'}
          </Text>
        )}
      </Pressable>
    ));
  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={[s.row, { gap: 6 }]}>
          <Image
            source={mark}
            style={{ width: 42, height: 42, borderRadius: 12 }}
          />
          <Text style={[s.heading, s.grow]}>A Minha Casa</Text>
          <View>
            <Tool
              icon="bell-outline"
              label="Avisos"
              onPress={() => setPanel(panel === 'alerts' ? '' : 'alerts')}
            />
            {low.length > 0 && (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 9,
                  right: 11,
                  width: 9,
                  height: 9,
                  borderRadius: 6,
                  backgroundColor: '#ed8e44',
                }}
              />
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Conta e preferências"
            onPress={() => router.navigate('/more')}
            style={{
              width: 40,
              height: 40,
              backgroundColor: '#086958',
              borderRadius: 22,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <Text style={{ color: '#ffffff', fontWeight: '800' }}>
              {name.charAt(0).toUpperCase() || 'AC'}
            </Text>
          </Pressable>
        </View>
        {panel === 'alerts' && (
          <UI.Card>
            <Heading title="Avisos" action="Fechar" on={() => setPanel('')} />
            <Text style={s.body}>
              {counts.length && !cached
                ? low.length
                  ? low.length + ' artigo(s) a repor.'
                  : 'Stock em dia.'
                : 'Inventário indisponível.'}
            </Text>
            {rows(low, false)}
          </UI.Card>
        )}
        <View
          style={{
            borderRadius: 22,
            backgroundColor: '#deefe6',
            padding: 18,
            gap: 5,
            overflow: 'hidden',
          }}
        >
          <Image
            accessible={false}
            source={{ uri: skyline }}
            resizeMode="stretch"
            style={{
              position: 'absolute',
              right: 0,
              bottom: 0,
              width: '100%',
              aspectRatio: 760 / 250,
              maxHeight: 175,
            }}
          />
          <Text style={{ fontWeight: '600', color: '#385e50' }}>
            {date.charAt(0).toUpperCase() + date.slice(1)}
          </Text>
          <Text style={[s.title, { color: '#133d33' }]}>
            {name ? 'Olá, ' + name + '!' : 'Olá!'}
          </Text>
          <Text style={{ color: '#23493f', fontSize: 15 }}>
            O teu dia em casa.
          </Text>
          <UI.Button
            label="Adicionar"
            icon={<Icon name="plus" color="white" size={20} />}
            onPress={() => setPanel(panel === 'add' ? '' : 'add')}
            style={{
              marginTop: 12,
              alignSelf: 'flex-start',
              backgroundColor: '#086958',
            }}
            labelStyle={{ color: 'white' }}
          />
        </View>
        {panel === 'add' && (
          <UI.Card>
            <Heading
              title="Adicionar"
              action="Fechar"
              on={() => setPanel('')}
            />
            {[
              'Artigo no inventário',
              'Artigo nas compras',
              'Movimento da casa',
            ].map((v, i) => (
              <UI.Button
                key={v}
                label={v}
                variant="secondary"
                onPress={() =>
                  i === 2
                    ? finance(book?.accounts.size ? 'Novo' : 'Nova conta')
                    : open(i ? 'plan' : 'add')
                }
              />
            ))}
          </UI.Card>
        )}
        {demo && <Text style={s.link}>Demonstração · Dados fictícios</Text>}
        <Account compact />
        {!demo && (
          <UI.Button
            variant="secondary"
            label={
              personal
                ? 'Voltar ao resumo da casa'
                : 'Consultar resumo multibanco'
            }
            onPress={() => togglePersonal(!personal)}
          />
        )}
        {personal && !demo && (
          <View
            style={{ gap: 14, opacity: covered ? 0 : 1 }}
            pointerEvents={covered ? 'none' : 'auto'}
            importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
          >
            <Banks uid={profile()} compact />
            <UI.Button
              label="Gerir bancos e movimentos"
              onPress={() => finance('Bancos')}
            />
          </View>
        )}
        {!personal &&
          !covered &&
          (book ? (
            <Overview {...book} go={finance} home />
          ) : (
            <UI.Card>
              <Heading
                title="Resumo financeiro"
                action="Ver finanças"
                on={() => finance('Resumo')}
              />
              <Text style={s.body}>
                {failed
                  ? 'Resumo indisponível. Confirma o acesso em Finanças.'
                  : 'A atualizar…'}
              </Text>
            </UI.Card>
          ))}
        {cached && (
          <Text style={s.small}>
            Contagens guardadas há menos de 5 minutos.
          </Text>
        )}
        <UI.Card>
          <Heading
            title="Lista de compras"
            action="Ver lista"
            on={() => router.navigate('/shopping')}
          />
          <Text style={s.small}>
            {!counts.length
              ? 'Lista indisponível'
              : cached
                ? counts[1] + ' artigos'
                : !list.length
                  ? 'A lista está vazia.'
                  : cart.checked.length + ' de ' + list.length + ' no carrinho'}
          </Text>
          {!!list.length && (
            <UI.ProgressBar
              value={(100 * cart.checked.length) / list.length}
              label="Artigos no carrinho"
            />
          )}
          {rows(list, true)}
          <UI.Button
            label="Adicionar artigo"
            variant="secondary"
            icon={<Icon name="plus" size={20} color={c.primary} />}
            onPress={() => open('plan')}
          />
        </UI.Card>
        <UI.Card>
          <Heading
            title="Stock baixo"
            action="Ver inventário"
            on={() => open(low.length ? 'low' : '')}
          />
          {rows(low, false)}
          <Text style={s.small}>
            {!counts.length
              ? 'Inventário indisponível'
              : counts[0] +
                ' artigos em casa' +
                (cached
                  ? ''
                  : low.length
                    ? ' · ' + low.length + ' a repor'
                    : ' · Tudo em dia')}
          </Text>
        </UI.Card>
      </ScrollView>
    </SafeAreaView>
  );
}
