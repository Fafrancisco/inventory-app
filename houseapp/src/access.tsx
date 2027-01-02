import {
  createContext,
  useContext,
  useState,
  useRef,
  type ReactNode,
} from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { signInWithGoogle } from './google';
import { database, profile, selectProfile } from './profile';
import { record } from './lab';
import { initialize, initializeScannedProducts } from './inventory/storage';
import { locationKey } from './inventory/places';
import { importCopy } from './import';
import { Button } from './inventory/ui';
import { s } from './inventory/theme';
const Access = createContext((_: boolean) => {
  void _;
});
export function Profiles({ children }: { children: ReactNode }) {
  const ticket = useRef(0);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  async function change(enter: boolean) {
    if (pending) return;
    const current = ++ticket.current;
    setPending(true);
    try {
      if (enter) {
        const copy = await signInWithGoogle();
        if (current !== ticket.current) return;
        selectProfile(copy.uid);
        initialize();
        initializeScannedProducts();
        if (
          !database.getFirstSync(
            "select 1 from sqlite_master where type='table' and name='imported'",
          )
        ) {
          importCopy(database, copy, locationKey);
          record('Cópia da casa importada');
          Alert.alert(
            'Casa importada',
            copy.items.length +
              ' artigos · ' +
              copy.products.length +
              ' produtos · ' +
              copy.requests.length +
              ' pedidos de compras.',
          );
        }
      } else selectProfile('demo');
    } catch {
      if (current !== ticket.current) return;
      selectProfile('demo');
      Alert.alert(
        'Não foi possível abrir a casa',
        'Confirma a ligação e escolhe uma das contas Google da casa. Se o navegador não regressar ao LAB, verifica o endereço de retorno no Supabase.',
      );
    } finally {
      if (current === ticket.current) {
        setRevision((v) => v + 1);
        setPending(false);
      }
    }
  }
  return (
    <Access.Provider value={change}>
      <View
        style={{ flex: 1, display: pending ? 'none' : 'flex' }}
        key={revision}
      >
        {children}
      </View>
      {pending && (
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
          }}
        >
          <ActivityIndicator color="#076b61" />
          <Text style={s.body}>A abrir a casa…</Text>
          <Button
            label="Cancelar"
            onPress={() => {
              ticket.current++;
              setPending(false);
            }}
          />
        </View>
      )}
    </Access.Provider>
  );
}
export function Account() {
  const change = useContext(Access);
  const demo = profile() === 'demo';
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.body}>
        {demo
          ? 'Entra com a conta Google da casa para abrir a cópia do inventário e das compras.'
          : 'Casa aberta · As alterações ficam neste telemóvel. Ao sair, a cópia fica guardada para a próxima entrada.'}
      </Text>
      <Button
        label={demo ? 'Entrar com Google' : 'Sair da casa'}
        onPress={() => change(demo)}
      />
    </View>
  );
}
