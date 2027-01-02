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
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: '#076b61',
            tabBarInactiveTintColor: '#586f73',
            tabBarHideOnKeyboard: true,
          }}
        >
          {areas.map(([name, title, icon]) => (
            <Tabs.Screen
              key={name}
              name={name}
              options={{
                title,
                tabBarIcon: ({ size, color }) => (
                  <MaterialCommunityIcons
                    name={icon}
                    size={size}
                    color={typeof color === 'string' ? color : '#076b61'}
                  />
                ),
              }}
            />
          ))}
        </Tabs>
      </Profiles>
    </SafeAreaProvider>
  );
}
