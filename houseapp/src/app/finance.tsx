import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { useAppLock } from '../access';
import { Wallet } from '../money/Wallet';
import { s } from '../inventory/theme';

function Protected() {
  usePreventScreenCapture('finance-lab');
  const lock = useAppLock();
  const [hidden, hide] = useState(false);
  useEffect(() => {
    // Android overlays can temporarily cover the app, including its signing prompt.
    const blur = AppState.addEventListener('blur', () => hide(true));
    const focus = AppState.addEventListener('focus', () => hide(false));
    return () => {
      blur.remove();
      focus.remove();
    };
  }, []);
  return (
    <SafeAreaView style={s.screen}>
      <View
        style={[
          s.content,
          { flex: 1, paddingBottom: 0, opacity: hidden ? 0 : 1 },
        ]}
        pointerEvents={hidden ? 'none' : 'auto'}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      >
        <Wallet lock={lock} />
      </View>
    </SafeAreaView>
  );
}

export default function Finance() {
  const active = useIsFocused();
  return active ? <Protected /> : null;
}
