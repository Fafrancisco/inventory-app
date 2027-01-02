import { useRevision } from '../refresh';
import { Account } from '../access';
import { profile } from '../profile';
import mark from '../../lab.png';
import { router, useFocusEffect } from 'expo-router';
import { useState, useCallback } from 'react';
import { Image, Text, Pressable, ScrollView, View } from 'react-native';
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
  useFocusEffect(
    useCallback(() => {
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
        setCounts([items.filter((i) => !i.planned).length, listed.length]);
      } catch {
        setCounts([]);
      }
    }, [revision]),
  );
  const links = [
    ['/inventory', 'Inventário', 'archive-outline', '#087461'],
    ['/shopping', 'Compras', 'basket-outline', '#ab5906'],
    ['/finance', 'Finanças', 'shield-lock-outline', '#235eae'],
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
        <Text style={s.heading}>A tua casa</Text>
        {links.map(([href, title, icon, color], i) => (
          <Pressable
            key={href}
            accessibilityRole="button"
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
                  ? 'Área protegida'
                  : counts.length
                    ? counts[i] + (i ? ' na lista' : ' artigos')
                    : 'Abrir'}
              </Text>
            </View>
            <Icon name="chevron-right" size={22} color={color} />
          </Pressable>
        ))}
        <Text style={s.small}>
          As alterações não são enviadas para a Inventory App nem para bancos.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
