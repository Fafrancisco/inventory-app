import { resetBasket } from './basket';
import { purgeBanks } from './money/bankMemory';
import { createGeneration } from '@fafrancisco/core';
import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  type ReactNode,
} from 'react';
import { ActivityIndicator, Alert, AppState, Text, View } from 'react-native';
import { screenGate, navigationMemory } from './security';
import { verifyDevice } from './device';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  hasSession,
  logout,
  openHouse,
  closeHouse,
  signInWithGoogle,
} from './google';
import { profile, selectProfile } from './profile';
import { forgetFile } from './money/picker';
import { engine, type Status } from './sync';
import { notify } from './refresh';
import { Button } from './inventory/ui';
import { s } from './inventory/theme';
import type { Choice } from './merge';
type Page = 'boot' | 'demo' | 'busy' | 'open' | 'locked';
type AccessValue = {
  navigation: ReturnType<typeof navigationMemory>;
  status: Status;
  login: () => void;
  exit: () => void;
  lock: () => void;
  sync: (choice?: Choice) => void;
};
const Access = createContext<AccessValue | null>(null);
export function useNavigationMemory() {
  const access = useContext(Access);
  if (!access) throw Error('Missing app session');
  return access.navigation;
}
export function useAppLock() {
  const access = useContext(Access);
  if (!access) throw Error('Missing app session');
  return access.lock;
}
export function Profiles({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<Page>('boot');
  const [error, setError] = useState('');
  const [status, show] = useState<Status>({ message: '' });
  const current = useRef<Page>('boot');
  const tick = useRef<ReturnType<typeof engine> | null>(null);
  const generation = useRef(createGeneration()).current;
  const gate = useRef(screenGate(Date.now)).current;
  const navigation = useRef(navigationMemory()).current;
  const background = useRef(0);
  const returning = useRef(false);
  function move(p: Page) {
    if (p !== 'open') gate.lock();
    current.current = p;
    setPage(p);
  }
  function automaticUnlock() {
    if (current.current === 'locked' && AppState.currentState === 'active')
      void enter(false);
  }
  function lock() {
    if (current.current !== 'open') return;
    generation.invalidate();
    closeHouse();
    tick.current = null;
    move('locked');
    show({ message: '' });
  }
  async function exit(message = '') {
    purgeBanks();
    navigation.reset();
    forgetFile();
    generation.invalidate();
    closeHouse();
    tick.current = null;
    move('busy');
    show({ message: '' });
    try {
      await logout();
      resetBasket();
      selectProfile('demo');
      setError(message);
      move('demo');
    } catch {
      setError('Não foi possível remover a sessão. Tenta novamente.');
      move('locked');
    }
  }
  async function enter(fresh: boolean) {
    if (!['locked', 'demo'].includes(current.current)) return;
    if (fresh) navigation.reset();
    const id = generation.next();
    move('busy');
    setError('');
    try {
      const verified = await gate.unlock(() =>
        verifyDevice('Desbloquear A Minha Casa · LAB'),
      );
      if (!generation.isCurrent(id)) return;
      if (!verified || AppState.currentState !== 'active') throw Error('lock');
      if (fresh) await signInWithGoogle();
      if (!generation.isCurrent(id)) return;
      const epoch = background.current;
      const server = await openHouse();
      if (!generation.isCurrent(id)) return;
      if (
        !gate.allowed() ||
        epoch !== background.current ||
        AppState.currentState !== 'active'
      ) {
        closeHouse();
        move('locked');
        return;
      }
      navigation.bind(server.uid);
      selectProfile(server.uid);
      const valid = () =>
        generation.isCurrent(id) &&
        current.current === 'open' &&
        gate.allowed() &&
        AppState.currentState === 'active';
      tick.current = engine(
        server.uid,
        valid,
        show,
        notify,
        () => void exit('A sessão terminou. Volta a entrar com Google.'),
        server,
      );
      move('open');
      await tick.current(true);
    } catch (e) {
      if (!generation.isCurrent(id)) return;
      if (e instanceof Error && e.message === 'access') {
        await exit(
          'Sessão inválida ou sem acesso à casa. Volta a entrar com uma conta autorizada.',
        );
        return;
      }
      setError(
        e instanceof Error && e.message === 'lock'
          ? 'Desbloqueio cancelado. Confirma a biometria ou o PIN do telemóvel.'
          : 'Não foi possível abrir a casa. Confirma a ligação e tenta novamente.',
      );
      move((await hasSession().catch(() => true)) ? 'locked' : 'demo');
    }
  }
  useEffect(() => {
    let alive = true;
    void hasSession()
      .then((saved) => {
        if (!alive) return;
        move(saved ? 'locked' : 'demo');
        if (saved) {
          if (AppState.currentState === 'active') automaticUnlock();
          else returning.current = true;
        }
      })
      .catch(() => {
        if (alive) move('locked');
      });
    const sub = AppState.addEventListener('change', (value) => {
      if (value !== 'active') {
        returning.current = true;
        background.current++;
        lock();
      } else if (returning.current) {
        returning.current = false;
        automaticUnlock();
      }
    });
    const idle = setInterval(() => {
      if (current.current === 'open' && !gate.allowed()) {
        lock();
        automaticUnlock();
      }
    }, 500);
    const timer = setInterval(() => {
      if (current.current === 'open') void tick.current?.();
    }, 2500);
    return () => {
      alive = false;
      sub.remove();
      clearInterval(timer);
      clearInterval(idle);
      gate.lock();
      generation.invalidate();
      closeHouse();
    };
  }, [gate]);
  if (page !== 'open' && page !== 'demo')
    return (
      <SafeAreaView style={s.screen}>
        <View
          style={[s.content, { flex: 1, justifyContent: 'center', gap: 16 }]}
        >
          <Text style={s.title}>A Minha Casa</Text>
          {page === 'locked' ? (
            <>
              <Text style={s.body}>Casa bloqueada · LAB</Text>
              <Text style={s.body}>
                Um desbloqueio para toda a app. A casa bloqueia ao sair da app
                ou após dois minutos de inatividade.
              </Text>
              {!!error && <Text style={s.body}>{error}</Text>}
              <Button label="Desbloquear" onPress={() => void enter(false)} />
              <Button
                secondary
                label="Sair da conta"
                onPress={() => void exit()}
              />
            </>
          ) : (
            <>
              <ActivityIndicator color="#076b61" />
              <Text style={s.body}>A abrir a casa…</Text>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  return (
    <Access.Provider
      value={{
        navigation,
        status,
        login: () => void enter(true),
        lock,
        exit: () => void exit(),
        sync: (choice) => void tick.current?.(true, choice, status.conflict),
      }}
    >
      {!!error && (
        <SafeAreaView edges={['top']}>
          <Text style={s.body}>{error}</Text>
        </SafeAreaView>
      )}
      <View
        style={{ flex: 1 }}
        onTouchStart={() => {
          if (current.current !== 'open') return;
          if (!gate.allowed()) {
            lock();
            automaticUnlock();
          } else gate.touch();
        }}
      >
        {children}
      </View>
    </Access.Provider>
  );
}
export function Account({ compact = false }: { compact?: boolean }) {
  const value = useContext(Access)!;
  const { status, login, exit, lock, sync } = value;
  const issue = status.conflict;
  if (profile() === 'demo')
    return (
      <View style={{ gap: 8 }}>
        <Text style={s.body}>
          Entra com Google para sincronizar o inventário e as compras da casa. A
          demonstração fica neste telemóvel.
        </Text>
        <Button label="Entrar com Google" onPress={login} />
      </View>
    );
  if (compact && !issue) return null;
  function resolve(choice: Choice) {
    Alert.alert(
      'Confirmar versão',
      choice === 'local'
        ? 'As alterações escolhidas serão enviadas para os outros dispositivos LAB.'
        : 'A versão partilhada substitui os dados locais em conflito.',
      [
        { text: 'Cancelar' },
        { text: 'Confirmar', onPress: () => sync(choice) },
      ],
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>{status.message}</Text>
      {issue ? (
        <>
          <Text style={s.body}>
            {issue.details}{' '}
            {issue.all
              ? 'A escolha substitui a lista completa.'
              : 'As restantes alterações compatíveis serão combinadas.'}
          </Text>
          <Button
            label="Usar a versão da casa"
            onPress={() => resolve('remote')}
          />
          <Button
            secondary
            label="Usar a deste telemóvel"
            onPress={() => resolve('local')}
          />
        </>
      ) : (
        <Button secondary label="Sincronizar agora" onPress={() => sync()} />
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button secondary label="Bloquear" onPress={lock} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            secondary
            label="Sair da conta"
            onPress={() =>
              Alert.alert(
                'Sair da conta?',
                'A cópia local fica guardada. Alterações pendentes serão retomadas na próxima entrada.',
                [{ text: 'Cancelar' }, { text: 'Sair', onPress: exit }],
              )
            }
          />
        </View>
      </View>
    </View>
  );
}
