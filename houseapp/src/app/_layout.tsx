import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { UI } from '../controls';
import { Profiles } from '../access';
import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

const areas = [
  ['index', 'Início', 'home-outline'],
  ['inventory', 'Inventário', 'archive-outline'],
  ['shopping', 'Compras', 'basket-outline'],
  ['finance', 'Finanças', 'shield-lock-outline'],
  ['more', 'Mais', 'dots-horizontal'],
] as const;
export default function Layout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Profiles>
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
                if (
                  !event.defaultPrevented &&
                  route !== state.routes[state.index]
                )
                  navigateToTab(route.key);
              }}
            />
          )}
        >
          {areas.map(([name, title]) => (
            <Tabs.Screen key={name} name={name} options={{ title }} />
          ))}
        </Tabs>
      </Profiles>
    </SafeAreaProvider>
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
            color={current === id ? '#076b61' : '#586f73'}
          />
        ),
      }))}
    />
  );
}
