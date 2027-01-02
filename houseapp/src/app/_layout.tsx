import { useNight, palette } from '../appearance';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { UI } from '../controls';
import { Profiles, useNavigationMemory } from '../access';
import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

const areas = [
  ['index', 'Início', 'home-outline'],
  ['inventory', 'Inventário', 'archive-outline'],
  ['shopping', 'Compras', 'basket-outline'],
  ['finance', 'Finanças', 'wallet-outline'],
  ['more', 'Mais', 'dots-horizontal'],
] as const;
export default function Layout() {
  const night = useNight();
  return (
    <SafeAreaProvider>
      <StatusBar style={night ? 'light' : 'dark'} />
      <Profiles>
        <HouseTabs key={String(night)} />
      </Profiles>
    </SafeAreaProvider>
  );
}

function HouseTabs() {
  const memory = useNavigationMemory();
  const [start] = useState(memory.tab);
  // Expo Router uses the first declared screen as the default tab.
  const ordered = [
    ...areas.filter(([name]) => name === start),
    ...areas.filter(([name]) => name !== start),
  ];
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={({ state, emitter, navigateToTab, insets }) => (
        <Navigation
          bottom={insets.bottom ?? 0}
          current={state.routes[state.index].name}
          select={(name) => {
            const route = state.routes.find((r) => r.name === name);
            if (!route) return;
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!event.defaultPrevented && route !== state.routes[state.index])
              navigateToTab(route.key);
          }}
        />
      )}
    >
      {ordered.map(([name, title]) => (
        <Tabs.Screen key={name} name={name} options={{ title }} />
      ))}
    </Tabs>
  );
}

function Navigation({
  bottom,
  current,
  select,
}: {
  bottom: number;
  current: string;
  select: (name: string) => void;
}) {
  const memory = useNavigationMemory();
  const first = useRef(true);
  useLayoutEffect(() => {
    // Expo may supply an existing route when the navigator mounts again.
    if (first.current) {
      first.current = false;
      if (current !== memory.tab && memory.tab !== 'index') {
        select(memory.tab);
        return;
      }
    }
    memory.visit(current);
  }, [memory, current, select]);
  const [hidden, hide] = useState(Keyboard.isVisible());
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => hide(true)),
      b = Keyboard.addListener('keyboardDidHide', () => hide(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  if (hidden) return null;
  return (
    <UI.BottomNav
      style={{ paddingBottom: bottom + 4 }}
      active={current}
      onSelect={select}
      items={areas.map(([id, label, icon]) => ({
        id,
        label,
        icon: (
          <MaterialCommunityIcons
            name={icon}
            size={23}
            color={current === id ? palette.primary : palette.muted}
          />
        ),
      }))}
    />
  );
}
