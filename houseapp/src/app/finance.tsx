import { signing } from '../money/device';
import { Wallet } from '../money/Wallet';
import { record } from '../lab';
import { useCallback, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { verifyDevice } from '../device';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { Button } from '../inventory/ui';
import { s } from '../inventory/theme';
import { screenGate } from '../security';

function Protected() {
  usePreventScreenCapture('finance-lab');
  const gate = useRef(screenGate(Date.now)).current;
  const [hidden, hide] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef(0);
  const lock = useCallback(() => {
    attempt.current++;
    gate.lock();
    setBusy(false);
    hide(false);
    setOpen(false);
    setError('');
  }, [gate]);
  useFocusEffect(
    useCallback(() => {
      const state = AppState.addEventListener('change', (next) => {
        if (next !== 'active') lock();
      });
      const blur = AppState.addEventListener('blur', () => {
        if (gate.allowed()) {
          if (signing()) hide(true);
          else lock();
        }
      });
      const focus = AppState.addEventListener('focus', () => hide(false));
      const timer = setInterval(() => {
        if (!gate.allowed()) setOpen(false);
      }, 500);
      return () => {
        clearInterval(timer);
        state.remove();
        blur.remove();
        focus.remove();
        lock();
      };
    }, [gate, lock]),
  );
  async function authenticate() {
    if (busy || AppState.currentState !== 'active') return;
    setBusy(true);
    setError('');
    const id = ++attempt.current;
    const ok = await gate.unlock(() =>
      verifyDevice('Desbloquear Finanças · LAB'),
    );
    if (id !== attempt.current) return;
    setBusy(false);
    setOpen(ok);
    record(ok ? 'Finanças desbloqueadas' : 'Desbloqueio recusado ou cancelado');
    if (!ok)
      setError(
        'Acesso bloqueado. Verifica a segurança do dispositivo e tenta novamente.',
      );
  }
  return (
    <SafeAreaView style={s.screen}>
      <View
        style={[s.content, { flex: 1, paddingBottom: 0 }]}
        onTouchStart={() => gate.touch()}
      >
        {open ? (
          <View
            style={{ flex: 1, opacity: hidden ? 0 : 1 }}
            pointerEvents={hidden ? 'none' : 'auto'}
            accessibilityElementsHidden={hidden}
            importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
          >
            <Wallet lock={lock} />
          </View>
        ) : (
          <>
            <Text style={s.title}>Finanças</Text>
            <Text style={s.body}>
              Confirma a tua identidade no dispositivo. A área volta a bloquear
              ao sair ou após dois minutos sem atividade.
            </Text>
            <Button
              disabled={busy}
              label={busy ? 'A confirmar…' : 'Desbloquear'}
              onPress={() => void authenticate()}
            />
            {!!error && <Text style={s.body}>{error}</Text>}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
export default function Finance() {
  const active = useIsFocused();
  return active ? <Protected /> : null;
}
