import { router, useIsFocused } from 'expo-router';
import { Local } from './inventory/local-app';

const routes = ['/inventory', '/shopping', '/more'] as const;
export function Section({ index }: { index: 0 | 1 | 2 }) {
  // Remount on focus to read committed stock changes from the other tab.
  const active = useIsFocused();
  return active ? (
    <Local
      section={index}
      navigate={(i) => router.navigate(routes[i])}
      onShared={() => router.navigate('/')}
    />
  ) : null;
}
