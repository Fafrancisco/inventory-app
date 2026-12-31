import { SavedLocations } from './location';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import { signInWithGoogle, supabase } from './auth';
import * as remote from './remote';
import type { Item } from './domain';
import { Inventory } from './inventory';
import { Scanner } from './scanner';
import { Button, ErrorText, Field, Pantry, Tool } from './ui';
import { s, theme as c } from './theme';

type House = { id: string; name: string };
export function SharedApp({ onLocal }: { onLocal: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!!supabase);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (active) {
        if (error) setMessage('Não foi possível recuperar a sessão.');
        setSession(data.session);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  async function login() {
    setWorking(true);
    setMessage('');
    try {
      await signInWithGoogle();
    } catch {
      setMessage(
        'Não foi possível entrar. Verifica a ligação e tenta novamente.',
      );
    } finally {
      setWorking(false);
    }
  }
  if (loading)
    return (
      <SafeAreaView style={[s.screen, { justifyContent: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </SafeAreaView>
    );
  if (session)
    return <Households key={session.user.id} userId={session.user.id} />;
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        <View
          style={[
            s.grow,
            { justifyContent: 'center', gap: 24, paddingVertical: 32 },
          ]}
        >
          <Pantry />
          <Text style={[s.title, s.center]}>A Minha Casa</Text>
          <Text style={[s.body, s.center]}>
            Vê o que tens em casa e leva a lista de compras contigo. A lista
            atualiza-se sempre que ajustas o stock.
          </Text>
        </View>
        <ErrorText message={message} />
        {supabase && (
          <Button
            label="Entrar com Google"
            icon="google"
            disabled={working}
            onPress={() => void login()}
          />
        )}
        <Button
          testID="try-local"
          label={supabase ? 'Usar só neste dispositivo' : 'Abrir inventário'}
          icon="cellphone"
          secondary={!!supabase}
          disabled={working}
          onPress={onLocal}
        />
        <Text style={[s.small, s.center]}>
          {supabase
            ? 'Entra com Google para partilhar uma casa. Os artigos locais ficam separados.'
            : 'Nesta versão, os artigos ficam apenas neste dispositivo.'}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Households({ userId }: { userId: string }) {
  const generation = useRef(0);
  const initialSelection = useRef(true);
  const [working, setWorking] = useState(false);
  const [locations, setLocations] = useState<string[]>([]);
  const [scanner, setScanner] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [homes, setHomes] = useState<House[]>([]);
  const [home, setHome] = useState<House | null>(null);
  const [members, setMembers] = useState<
    Awaited<ReturnType<typeof remote.members>>
  >([]);
  const [items, setItems] = useState<Item[]>([]);
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [generated, setGenerated] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);

  async function refresh(target: House | null) {
    const current = ++generation.current;
    setLoading(true);
    setMessage('');
    try {
      const [rows, people, operation, names] = await Promise.all([
        target ? remote.inventory(target.id) : remote.households(),
        target ? remote.members(target.id) : [],
        remote.pending(),
        target ? remote.savedLocations(target.id) : [],
      ]);
      if (current !== generation.current) return;
      if (target) {
        setItems(
          (rows as Item[]).map((x) => ({
            ...x,
            quantity: Number(x.quantity),
            minimum: Number(x.minimum),
          })),
        );
        setLocations(names);
        setMembers(people);
      } else {
        const houses = rows as House[];
        setHomes(houses);
        if (initialSelection.current) {
          initialSelection.current = false;
          if (houses.length === 1) {
            await select(houses[0]);
            return;
          }
        }
      }
      setPending(!!operation);
      setFailed(false);
    } catch {
      if (current === generation.current) {
        setFailed(true);
        setMessage('Não foi possível atualizar os dados. Verifica a ligação.');
      }
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }
  const startup = React.useEffectEvent(() => refresh(null));
  const invalidate = React.useEffectEvent(() => {
    generation.current++;
  });
  useEffect(() => {
    const start = setTimeout(() => void startup(), 0);
    return () => {
      clearTimeout(start);
      invalidate();
    };
  }, []);
  async function select(target: House | null) {
    setItems([]);
    setLocations([]);
    setMembers([]);
    setGenerated('');
    setName('');
    setCode('');
    setFailed(false);
    setHome(target);
    await refresh(target);
  }
  async function perform(
    task: () => Promise<unknown>,
    after?: () => Promise<void>,
  ) {
    if (working || loading) return false;
    setWorking(true);
    setMessage('');
    try {
      await task();
      if (after) await after();
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Não foi possível concluir.');
      return false;
    } finally {
      try {
        setPending(!!(await remote.pending()));
      } catch {
        setFailed(true);
        setMessage('Não foi possível verificar as alterações pendentes.');
      }
      setWorking(false);
    }
  }
  useEffect(() => {
    const api = supabase;
    if (!home || !api) return;
    let active = true,
      seq = 0;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      if (!active) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const ticket = ++seq,
          version = generation.current;
        try {
          const [next, names] = await Promise.all([
            remote.inventory(home!.id),
            remote.savedLocations(home!.id),
          ]);
          if (active && seq === ticket && version === generation.current) {
            setLocations(names);
            setItems(
              next.map((i) => ({
                ...i,
                quantity: Number(i.quantity),
                minimum: Number(i.minimum),
              })),
            );
          }
        } catch {
          if (active)
            setMessage('Sincronização interrompida. Desliza para atualizar.');
        }
      }, 400);
    }
    const channel = api
      .channel('stock-' + home.id)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'inventory_versions',
          filter: 'household_id=eq.' + home.id,
        },
        schedule,
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') schedule();
      });
    const interval = setInterval(schedule, 60000);
    return () => {
      active = false;
      clearInterval(interval);
      clearTimeout(timer);
      void api.removeChannel(channel);
    };
  }, [home]);
  const busy = working || loading;
  const disabled = busy || pending || failed;
  const notice = (
    <>
      <ErrorText message={message} />
      {failed && (
        <Button
          secondary
          label="Atualizar dados"
          disabled={busy}
          onPress={() => void refresh(home)}
        />
      )}
      {pending && (
        <View style={[s.note, { backgroundColor: c.warning }]}>
          <Text style={s.body}>
            Há uma alteração por confirmar. Usa a conta que iniciou a operação.
          </Text>
          <Button
            label="Tentar novamente"
            disabled={busy}
            onPress={() =>
              void perform(
                () => remote.command('create_household', {}, true),
                () => refresh(home),
              )
            }
          />
          <Button
            secondary
            label="Resolver operação pendente"
            disabled={busy}
            onPress={() =>
              Alert.alert(
                'Resolver operação?',
                'A app vai verificar se a alteração foi aplicada. Se ainda não tiver sido aplicada, será cancelada no servidor.',
                [
                  { text: 'Voltar', style: 'cancel' },
                  {
                    text: 'Resolver',
                    onPress: () =>
                      void perform(async () => {
                        const result = await remote.resolvePending();
                        await refresh(home);
                        setMessage(
                          result === 'applied'
                            ? 'A alteração já tinha sido aplicada.'
                            : 'A alteração foi cancelada e não será aplicada mais tarde.',
                        );
                      }),
                  },
                ],
              )
            }
          />
        </View>
      )}
      {working && <ActivityIndicator color={c.primary} />}
    </>
  );
  const signOut = (
    <Button
      label="Terminar sessão"
      secondary
      disabled={busy}
      onPress={() =>
        Alert.alert(
          'Terminar sessão?',
          pending
            ? 'Terás de voltar a entrar com esta conta para confirmar a alteração.'
            : undefined,
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Terminar sessão',
              onPress: () =>
                void perform(async () => {
                  const { error } = await supabase!.auth.signOut();
                  if (error) throw error;
                }),
            },
          ],
        )
      }
    />
  );
  if (!home && loading && initialSelection.current)
    return (
      <SafeAreaView style={[s.screen, { justifyContent: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </SafeAreaView>
    );
  if (!home)
    return (
      <SafeAreaView style={s.screen}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.content}
        >
          <Text style={s.title}>As minhas casas</Text>
          {notice}
          {loading ? (
            <ActivityIndicator />
          ) : (
            homes.map((h) => (
              <Button
                key={h.id}
                label={h.name}
                icon="home-outline"
                secondary
                disabled={busy}
                onPress={() => void select(h)}
              />
            ))
          )}
          <View style={s.line}>
            <Text style={s.heading}>
              {joining ? 'Entrar por convite' : 'Criar uma casa'}
            </Text>
          </View>
          {joining ? (
            <>
              <Field
                label="Código de convite"
                autoCapitalize="none"
                autoCorrect={false}
                value={code}
                onChangeText={setCode}
              />
              <Button
                label="Aceitar convite"
                disabled={disabled || !code.trim()}
                onPress={() =>
                  void perform(
                    () => remote.accept(code),
                    () => select(null),
                  )
                }
              />
            </>
          ) : (
            <>
              <Field
                label="Nome da casa"
                maxLength={100}
                placeholder="Ex. Casa da praia"
                value={name}
                onChangeText={setName}
              />
              <Button
                label="Criar casa"
                disabled={disabled || !name.trim()}
                onPress={() =>
                  void perform(
                    () =>
                      remote.command('create_household', {
                        p_name: name.trim(),
                      }),
                    () => select(null),
                  )
                }
              />
            </>
          )}
          <Button
            label={joining ? 'Criar uma casa' : 'Tenho um convite'}
            secondary
            disabled={busy}
            onPress={() => setJoining(!joining)}
          />
          <View style={s.grow} />
          {signOut}
        </ScrollView>
      </SafeAreaView>
    );

  function removeMember(
    id: string,
    person: { user_id: string; display_name: string },
  ) {
    const self = person.user_id === userId;
    Alert.alert(
      self ? 'Sair da casa?' : 'Remover ' + person.display_name + '?',
      'Esta conta deixará de aceder ao inventário da casa.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar',
          style: 'destructive',
          onPress: () =>
            void perform(
              () => remote.removeMember(id, person.user_id),
              () => (self ? select(null) : refresh(home)),
            ),
        },
      ],
    );
  }
  const settings = (
    <>
      <Text style={s.heading}>Membros</Text>
      {members.map((person) => (
        <View key={person.user_id} style={[s.row, s.line]}>
          <View style={s.grow}>
            <Text style={s.name}>
              {person.display_name}
              {person.user_id === userId ? ' (tu)' : ''}
            </Text>
            <Text selectable style={s.small}>
              Conta {person.user_id.slice(0, 8)}
            </Text>
          </View>
          {members.length > 1 && (
            <Tool
              icon={
                person.user_id === userId
                  ? 'exit-to-app'
                  : 'account-minus-outline'
              }
              label={
                person.user_id === userId
                  ? 'Sair da casa'
                  : 'Remover ' + person.display_name
              }
              disabled={disabled}
              onPress={() => removeMember(home.id, person)}
            />
          )}
        </View>
      ))}
      <Text style={s.body}>
        Um convite dá acesso ao inventário da casa. Só pode ser usado uma vez e
        expira em 24 horas.
      </Text>
      {generated && (
        <View style={s.note}>
          <Text selectable style={s.name}>
            {generated}
          </Text>
          <Button
            label="Partilhar código"
            icon="share-variant-outline"
            onPress={() =>
              void perform(() => Share.share({ message: generated }))
            }
          />
        </View>
      )}
      <Button
        label={generated ? 'Criar outro convite' : 'Criar convite'}
        icon="account-plus-outline"
        secondary={!!generated}
        disabled={disabled}
        onPress={() =>
          void perform(async () => setGenerated(await remote.invite(home.id)))
        }
      />
      <Button
        label="Mudar de casa"
        secondary
        disabled={busy}
        onPress={() => void select(null)}
      />
      {signOut}
    </>
  );
  const reload = () => refresh(home);
  return (
    <SavedLocations.Provider value={locations}>
      <Inventory
        addLocation={(name) =>
          perform(() => remote.addLocation(home.id, name), reload)
        }
        onScan={setScanner}
        key={home.id}
        items={items}
        act={(a) => perform(() => remote.workflow(home.id, a), reload)}
        house={home.name}
        settings={settings}
        disabled={disabled}
        loading={loading}
        failed={failed}
        refresh={busy ? undefined : reload}
        notice={notice}
        message={message}
        save={(item) => {
          const fields = {
            p_household: home.id,
            p_name: item.name,
            p_minimum: item.minimum,
            p_unit: item.unit,
            p_location: item.location,
          };
          return perform(
            () =>
              item.id
                ? remote.command('manage_inventory_item', {
                    ...fields,
                    p_item: item.id,
                    p_archive: false,
                  })
                : remote.command('create_inventory_item', {
                    ...fields,
                    p_quantity: item.quantity,
                  }),
            reload,
          );
        }}
        loadProducts={(item) =>
          remote.productsForHouseholdItem(home.id, item.id)
        }
        adjustProduct={(item, barcode, delta) =>
          perform(
            () =>
              remote.command('adjust_product_stock', {
                p_household: home.id,
                p_item: item.id,
                p_barcode: barcode,
                p_delta: delta,
              }),
            reload,
          )
        }
        adjust={(item, delta) =>
          perform(
            () =>
              remote.command('adjust_inventory', {
                p_household: home.id,
                p_item: item.id,
                p_delta: delta,
              }),
            reload,
          )
        }
        remove={(item) =>
          perform(
            () =>
              remote.command('manage_inventory_item', {
                p_household: home.id,
                p_item: item.id,
                p_name: null,
                p_minimum: null,
                p_unit: null,
                p_location: null,
                p_archive: true,
              }),
            reload,
          )
        }
      />
      {scanner !== null && (
        <Scanner
          place={scanner}
          key={home.id}
          loadHistory={(signal) => remote.associations(home.id, signal)}
          items={items.filter((i) => !i.planned && !i.archived_at)}
          close={() => setScanner(null)}
          find={(barcode) => remote.scannedProduct(home.id, barcode)}
          restore={(product) =>
            perform(
              () =>
                remote.command('restore_scanned_item', {
                  p_household: home.id,
                  p_item: product.itemId,
                  p_barcode: product.barcode,
                }),
              reload,
            )
          }
          save={(product, item) =>
            perform(
              () =>
                item
                  ? remote.command('create_scanned_item', {
                      p_household: home.id,
                      p_article_name: item.name,
                      p_location: item.location,
                      p_barcode: product.barcode,
                      p_name: product.name,
                      p_brand: product.brand,
                      p_package_label: product.size,
                    })
                  : remote.command('add_scanned_product', {
                      p_household: home.id,
                      p_item: product.itemId,
                      p_barcode: product.barcode,
                      p_name: product.name,
                      p_brand: product.brand,
                      p_package_label: product.size,
                    }),
              reload,
            )
          }
        />
      )}
    </SavedLocations.Provider>
  );
}
