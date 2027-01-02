import { Account } from '../access';
import { useNight, changeNight } from '../appearance';
import { UI } from '../controls';
import { Badge } from '../Overview';
import { Switch } from 'react-native';
import { useNavigationMemory } from '../access';
import { profile } from '../profile';
import { LabUpdates } from '../updates';
import { useState, useCallback, useRef } from 'react';
import { Alert, AppState, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { verifyDevice } from '../device';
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
  const night = useNight();
  const [list, setList] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const memory = useNavigationMemory();
  const [settings, setSettings] = useState(memory.settings);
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
        if (!(await verifyDevice('Confirmar operação · LAB')) || !valid()) {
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
        <UI.Card>
          <View style={s.row}>
            <Badge icon="account-outline" />
            <Text style={s.heading}>
              {profile() === 'demo' ? 'Demonstração' : 'A minha conta'}
            </Text>
          </View>
          <Account />
        </UI.Card>
        <UI.Card>
          <View style={s.row}>
            <Badge icon="weather-night" tone={3} />
            <Text style={[s.name, s.grow]}>Modo escuro</Text>
            <Switch
              disabled={busy}
              accessibilityLabel="Modo escuro"
              value={night}
              onValueChange={(v) => {
                try {
                  changeNight(v);
                } catch {
                  Alert.alert('Não foi possível guardar a preferência.');
                }
              }}
            />
          </View>
        </UI.Card>
        <UI.Card>
          <Text style={s.label}>
            A Minha Casa · LAB 0.1.4 · Framework 0.5.0 · Fase 2.4.3
          </Text>
          <LabUpdates />
        </UI.Card>
        <UI.Card>
          <View style={s.row}>
            <Badge icon="archive-outline" tone={2} />
            <Text style={s.heading}>Inventário</Text>
          </View>
          <Button
            label="Definições do inventário"
            secondary
            disabled={busy}
            onPress={() => {
              memory.openSettings();
              setSettings(true);
            }}
          />
          {profile() === 'demo' && (
            <Button
              label="Carregar artigos de exemplo"
              secondary
              disabled={busy}
              onPress={() => void run('seed')}
            />
          )}
        </UI.Card>
        <UI.Card>
          <View style={s.row}>
            <Badge icon="shield-check-outline" tone={1} />
            <Text style={[s.heading, s.grow]}>Cópia de segurança</Text>
          </View>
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
        </UI.Card>
        <UI.Card>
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
        </UI.Card>
      </ScrollView>
    </SafeAreaView>
  );
}
