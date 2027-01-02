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
import { normalize } from '../inventory/workflows';
import { needsShopping } from '../inventory/domain';
import { s } from '../inventory/theme';

export default function Home() {
  const revision = useRevision();
  const [counts, setCounts] = useState<number[]>([]);
  const [cached, setCached] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const lease = currentWorkspace();
      setCached(false);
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
        if (lease)
          void summary(lease)
            .then((c) => c.write(result))
            .catch(() => {});
      } catch {
        setCounts([]);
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
      };
    }, [revision]),
  );
  const links = [
    ['/inventory', 'Inventário', 'archive-outline', '#087461'],
    ['/shopping', 'Compras', 'basket-outline', '#ab5906'],
    ['/finance', 'Finanças', 'wallet-outline', '#235eae'],
  ] as const;
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        <View
          style={{
            backgroundColor: '#0f4c5c',
            padding: 24,
            borderRadius: 24,
            gap: 12,
          }}
        >
          <Image
            source={mark}
            style={{ width: 80, height: 80, borderRadius: 18, marginLeft: -12 }}
          />
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 29 }}>
            A Minha Casa
          </Text>
          <Text style={{ color: '#d2fff2' }}>
            LAB · {profile() === 'demo' ? 'Demonstração' : 'Casa partilhada'}
          </Text>
        </View>
        <Account />
        <UI.ScreenHeader title="A tua casa" />
        {cached && (
          <Text style={s.small}>
            Contagens guardadas há menos de 5 minutos.
          </Text>
        )}
        {links.map(([href, title, icon, color], i) => (
          <UI.Card
            key={href}
            label={title + (i < 2 && counts.length ? ', ' + counts[i] : '')}
            onPress={() => router.navigate(href)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              padding: 18,
              gap: 14,
              backgroundColor: 'white',
              borderRadius: 18,
            }}
          >
            <Icon name={icon} size={28} color={color} />
            <View style={s.grow}>
              <Text style={s.name}>{title}</Text>
              <Text style={s.small}>
                {i === 2
                  ? 'Contas e movimentos'
                  : counts.length
                    ? counts[i] + (i ? ' na lista' : ' artigos')
                    : 'Abrir'}
              </Text>
            </View>
            <Icon name="chevron-right" size={22} color={color} />
          </UI.Card>
        ))}
        <Text style={s.small}>
          As alterações não são enviadas para a Inventory App nem para bancos.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
