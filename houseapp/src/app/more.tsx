import { profile } from '../profile';
import { LabUpdates } from '../updates';
import { useState, useCallback, useRef } from 'react';
import { Alert, AppState, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import * as LocalAuth from 'expo-local-authentication';
import { Section } from '../section';
import {
  history,
  record,
  examples,
  lastCopy,
  snapshot,
  restore,
  type Entry,
} from '../lab';
import { s } from '../inventory/theme';
import { Button } from '../inventory/ui';

export default function Screen() {
  const [list, setList] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  const [status, setStatus] = useState('');
  const current = useRef(0);
  useFocusEffect(
    useCallback(() => {
      setList(history());
      const sub = AppState.addEventListener('change', (next) => {
        if (next !== 'active') current.current++;
      });
      return () => {
        current.current++;
        sub.remove();
        setSettings(false);
      };
    }, []),
  );
  async function run(task: 'seed' | 'copy' | 'restore') {
    if (busy) return;
    setBusy(true);
    setStatus('');
    const ticket = ++current.current;
    const valid = () =>
      ticket === current.current && AppState.currentState === 'active';
    try {
      if (task === 'seed') examples();
      else {
        const result = await LocalAuth.authenticateAsync({
          promptMessage: 'Confirmar operação · LAB',
          biometricsSecurityLevel: 'strong',
          disableDeviceFallback: false,
        });
        if (!result.success || !valid()) {
          record('Operação cancelada');
          setStatus('Operação cancelada.');
          return;
        }
        await (task === 'copy' ? snapshot : restore)(valid);
      }
      setStatus(
        task === 'seed'
          ? 'Exemplos disponíveis no inventário.'
          : task === 'copy'
            ? 'Cópia guardada neste dispositivo.'
            : 'Inventário e compras restaurados.',
      );
    } catch {
      setStatus(
        'Não foi possível concluir. Confirma o bloqueio do telemóvel e tenta novamente.',
      );
    } finally {
      setList(history());
      setBusy(false);
    }
  }
  if (settings) return <Section index={2} />;
  const date = lastCopy();
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.title}>Mais</Text>
        <Text style={s.label}>
          A Minha Casa · LAB 0.1.3 · Framework 0.5.0 · Fase 2
        </Text>
        <LabUpdates />
        <Button
          label="Definições do inventário"
          secondary
          disabled={busy}
          onPress={() => setSettings(true)}
        />
        {profile() === 'demo' && (
          <Button
            label="Carregar artigos de exemplo"
            secondary
            disabled={busy}
            onPress={() => void run('seed')}
          />
        )}
        <Text style={s.heading}>Cópia de segurança</Text>
        <Text style={s.body}>
          Inventário e compras do LAB. A cópia fica cifrada nesta instalação e
          perde-se se a desinstalares.
        </Text>
        <Text style={s.small}>
          {date
            ? 'Última cópia · ' + new Date(date).toLocaleString('pt-PT')
            : 'Ainda sem cópia'}
        </Text>
        <Button
          label="Guardar cópia local"
          disabled={busy}
          onPress={() =>
            date
              ? Alert.alert(
                  'Substituir a cópia anterior?',
                  'Só é guardada a cópia mais recente.',
                  [
                    { text: 'Cancelar' },
                    { text: 'Guardar', onPress: () => void run('copy') },
                  ],
                )
              : void run('copy')
          }
        />
        <Button
          label="Restaurar cópia"
          secondary
          disabled={busy || !date}
          onPress={() =>
            Alert.alert(
              'Restaurar o LAB?',
              'Na casa partilhada, a reposição também altera os dados dos restantes dispositivos LAB. Perdes as alterações posteriores à cópia.',
              [
                { text: 'Cancelar' },
                { text: 'Restaurar', onPress: () => void run('restore') },
              ],
            )
          }
        />
        {!!status && (
          <Text accessibilityLiveRegion="polite" style={s.label}>
            {status}
          </Text>
        )}
        <Text style={s.heading}>Atividade deste dispositivo</Text>
        {!list.length && <Text style={s.body}>Sem atividade registada.</Text>}
        {list.map((e, i) => (
          <View key={i}>
            <Text style={s.label}>{e.action}</Text>
            <Text style={s.small}>
              {new Date(e.at).toLocaleString('pt-PT')}
            </Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
