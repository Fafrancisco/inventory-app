import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Text, View, Switch } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { secureStorage } from '@fafrancisco/auth-expo';
import { createHttpClient } from '@fafrancisco/http';
import { singleFlight } from '@fafrancisco/core';
import { UI, Button } from '../controls';
import { s, theme as c } from '../inventory/theme';
import { currentWorkspace } from '../google';
import {
  institutions,
  bankURL,
  validOrigin,
  demoPanel,
  type Bank,
  type Panel,
  type Action,
} from './ais';
const device = secureStorage(SecureStore);
const messages: Record<string, string> = {
  access:
    'Acesso não confirmado. Verifica a autorização no banco e a configuração pessoal.',
  config:
    'Aplicação inativa ou configuração inválida. Confirma que só o serviço AIS está ativo, verifica a conta associada e o endereço de retorno.',
  quota: 'Limite de consultas atingido. Tenta mais tarde.',
  expired: 'Consentimento expirado. Volta a autorizar a consulta.',
  unsupported: 'O catálogo pessoal não confirmou este banco.',
  provider: 'Falha de comunicação. Verifica a ligação e volta a tentar.',
  large: 'O extrato excede o limite desta versão.',
  connected: 'Já existe uma ligação ativa.',
};
const date = (v: number) =>
  new Date(v).toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const money = (a: { minor: number; currency: string }) =>
  new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: a.currency,
  }).format(a.minor / 100);
const keyFor = singleFlight(async (key: string) => {
  const prior = await device.read(key);
  if (prior) return prior;
  const value = Array.from(Crypto.getRandomBytes(32), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
  await device.write(key, value);
  return value;
});
type Setup = { origin: string; auto: boolean };
const guide =
  'https://github.com/Fafrancisco/inventory-app/blob/feature/houseapp-phase1-isolated-20270101/houseapp/banking/README.md';
function decode(raw: unknown) {
  const r = raw as Panel & { problem?: string; link?: string };
  if (r.problem && Object.hasOwn(messages, r.problem))
    return { problem: r.problem };
  if (r.link) return { link: bankURL(r.link) };
  if (
    !Array.isArray(r.links) ||
    !Array.isArray(r.supported) ||
    r.links.length > 3
  )
    throw Error();
  for (const x of r.links) {
    if (
      !institutions.includes(x.bank) ||
      ![x.updated, x.next, x.until, x.count].every(Number.isSafeInteger) ||
      !Array.isArray(x.accounts) ||
      x.accounts.length > 8 ||
      (x.problem && !Object.hasOwn(messages, x.problem))
    )
      throw Error();
    for (const a of x.accounts) {
      if (
        !Array.isArray(a.rows) ||
        a.rows.length > 100 ||
        ![a.skipped, a.duplicates].every(Number.isSafeInteger)
      )
        throw Error();
      for (const v of a.balance ? [...a.rows, a.balance] : a.rows)
        if (
          !Number.isSafeInteger(v.minor) ||
          !['EUR', 'GBP', 'USD', 'CHF'].includes(v.currency)
        )
          throw Error();
      if (
        a.rows.some(
          (v) =>
            typeof v.date !== 'string' ||
            typeof v.description !== 'string' ||
            v.description.length > 120,
        )
      )
        throw Error();
    }
  }
  return { panel: r as Panel };
}
export function Banks({ uid }: { uid: string }) {
  const demo = uid === 'demo';
  const [preview, show] = useState(demo),
    [panel, setPanel] = useState<Panel | null>(null),
    [setup, save] = useState<Setup | null>(null);
  const [origin, edit] = useState(''),
    [fingerprint, setHash] = useState(''),
    [message, say] = useState(''),
    [busy, wait] = useState(false),
    [selected, select] = useState<Bank | null>(null);
  const [clock, now] = useState(Date.now);
  const scope = 'house.lab.ais.v1.' + uid;
  const task = useRef(new AbortController());
  const working = useRef(false);
  const configured = useRef<Setup | null>(null);
  const data = useRef<Panel | null>(null);
  const refresh = useRef<() => void>(() => {});
  const alive = () =>
    !task.current.signal.aborted && currentWorkspace()?.scope.userId === uid;
  async function request(cfg: Setup, action: Action, bank?: Bank) {
    const domain = validOrigin(cfg.origin);
    const secret = await keyFor(scope + '.' + domain.slice(8));
    if (!alive()) throw Error();
    const client = createHttpClient({
      origin: domain,
      timeoutMs: 55000,
      requireAccessToken: true,
      getAccessToken: async () => (alive() ? secret : null),
    });
    const result = await client.request({
      path: '/v1',
      method: 'POST',
      body: { action, bank },
      decode,
      signal: task.current.signal,
    });
    if (!alive()) throw Error();
    if (!result.ok)
      throw Error(
        result.error.kind === 'http' && result.error.status === 403
          ? 'access'
          : 'provider',
      );
    if (result.value.problem) throw Error(result.value.problem);
    if (result.value.link && action === 'connect') {
      await Linking.openURL(result.value.link);
      return;
    }
    const p = result.value.panel;
    if (!p) throw Error('provider');
    data.current = p;
    setPanel(p);
    now(Date.now());
    return p;
  }
  async function run(work: () => Promise<void>) {
    if (!alive() || working.current) return;
    working.current = true;
    wait(true);
    say('');
    try {
      await work();
    } catch (e) {
      if (alive()) {
        const code = e instanceof Error ? e.message : 'provider';
        say(Object.hasOwn(messages, code) ? messages[code] : messages.provider);
        if (code === 'access') {
          data.current = null;
          setPanel(null);
        }
      }
    } finally {
      working.current = false;
      if (alive()) wait(false);
    }
  }
  async function configure(cfg: Setup) {
    await device.write(scope, JSON.stringify(cfg));
    if (alive()) {
      configured.current = cfg;
      save(cfg);
      edit(cfg.origin);
    }
  }
  async function automatic() {
    const cfg = configured.current;
    if (!cfg?.auto || preview) return;
    for (const x of data.current?.links ?? []) {
      if (!alive() || !configured.current?.auto) return;
      if (
        x.until > Date.now() &&
        Date.now() >= x.next &&
        Date.now() - x.updated >= 21600000 &&
        !x.problem
      )
        await request(cfg, 'refresh', x.bank);
    }
  }
  refresh.current = () => {
    if (configured.current?.auto && !preview) void run(automatic);
  };
  useEffect(() => {
    if (demo) return;
    const ctrl = new AbortController();
    task.current = ctrl;
    void run(async () => {
      const value = await device.read(scope);
      if (!value || ctrl.signal.aborted) return;
      const cfg = JSON.parse(value) as Setup;
      validOrigin(cfg.origin);
      configured.current = cfg;
      save(cfg);
      edit(cfg.origin);
      await request(cfg, 'status');
      await automatic();
    });
    const timer = setInterval(() => {
      now(Date.now());
      refresh.current();
    }, 60000);
    return () => {
      clearInterval(timer);
      ctrl.abort();
    };
  }, [uid]);
  const current = preview ? demoPanel() : panel;
  const listed = current?.links.filter((b) => b.until > clock) ?? [];
  const overview = listed.flatMap((x) =>
    x.accounts.flatMap((a) => (a.balance ? [a.balance] : [])),
  );
  const combined = overview.reduce((sum, b) => sum + b.minor, 0);
  const total =
    overview.length > 0 &&
    listed.every(
      (x) =>
        !x.problem &&
        x.accounts.length === x.count &&
        x.accounts.every((a) => a.balance),
    ) &&
    overview.every(
      (b) => b.currency === 'EUR' && b.type === overview[0].type,
    ) &&
    Number.isSafeInteger(combined);
  const query = (action: Action, bank?: Bank) => {
    if (setup)
      void run(async () => {
        await request(setup, action, bank);
      });
  };
  return (
    <>
      <UI.Card style={{ backgroundColor: '#104C57', gap: 9 }}>
        <Text style={{ color: '#ABF2D7', fontWeight: '700' }}>
          {preview ? 'DEMONSTRAÇÃO · DADOS FICTÍCIOS' : 'PESSOAL · SÓ LEITURA'}
        </Text>
        <Text style={{ fontWeight: '700', fontSize: 24, color: 'white' }}>
          {total ? money({ currency: 'EUR', minor: combined }) : 'Bancos'}
        </Text>
        <Text style={{ color: 'white', lineHeight: 20 }}>
          {total
            ? 'Soma dos saldos apresentados · ' +
              overview.length +
              ' conta(s). '
            : ''}
          Fora das contas partilhadas da casa. Sem pagamentos.
        </Text>
      </UI.Card>
      {!demo && (
        <Button
          secondary
          disabled={busy}
          label={preview ? 'Voltar à área pessoal' : 'Ver demonstração'}
          onPress={() => {
            show(!preview);
            select(null);
            say('');
          }}
        />
      )}
      {preview && (
        <Text style={s.body}>Exemplo local. Nenhum banco foi contactado.</Text>
      )}
      {!preview && (
        <>
          {!setup ? (
            <UI.Card>
              <Text style={s.heading}>Ativar a consulta pessoal</Text>
              <Text style={s.body}>
                Usa apenas o teu conector Workers Free e uma aplicação pessoal
                restrita da Enable Banking. A chave privada fica no conector.
                Nunca introduzas códigos bancários no LAB.
              </Text>
              <Button
                secondary
                label="Abrir guia de ativação"
                onPress={() =>
                  void Linking.openURL(guide).catch(() =>
                    say('Não foi possível abrir o guia.'),
                  )
                }
              />
              <UI.Field
                label="Endereço do teu conector"
                placeholder="https://nome.conta.workers.dev"
                value={origin}
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={(v) => {
                  edit(v);
                  setHash('');
                }}
                editable={!busy}
              />
              <Button
                disabled={busy}
                label="Gerar identificação deste dispositivo"
                onPress={() =>
                  void run(async () => {
                    let url;
                    try {
                      url = validOrigin(
                        origin.trim().toLowerCase().replace(/\/$/, ''),
                      );
                    } catch {
                      say('Usa o endereço HTTPS workers.dev, sem caminhos.');
                      return;
                    }
                    const key = await keyFor(scope + '.' + url.slice(8));
                    const h = await Crypto.digestStringAsync(
                      Crypto.CryptoDigestAlgorithm.SHA256,
                      key,
                    );
                    if (alive()) {
                      edit(url);
                      setHash(h);
                    }
                  })
                }
              />
              {!!fingerprint && (
                <>
                  <Text style={s.label}>
                    PAIR_HASH · Copia para o teu conector
                  </Text>
                  <Text selectable style={s.small}>
                    {fingerprint}
                  </Text>
                  <Button
                    disabled={busy}
                    label="Validar conector gratuito"
                    onPress={() =>
                      Alert.alert(
                        'Confirmar uso pessoal',
                        'Confirmas que usas Workers Free, a Enable Banking em modo restrito sem contrato pago e apenas contas próprias?',
                        [
                          { text: 'Cancelar' },
                          {
                            text: 'Confirmo',
                            onPress: () =>
                              void run(async () => {
                                const cfg = { origin, auto: false };
                                const p = await request(cfg, 'catalogue');
                                if (p) await configure(cfg);
                              }),
                          },
                        ],
                      )
                    }
                  />
                </>
              )}
            </UI.Card>
          ) : (
            <>
              <UI.Card>
                <Text style={s.label}>{setup.origin}</Text>
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <Text style={[s.body, { flex: 1 }]}>
                    Atualizar após 6 h ao consultar Bancos
                  </Text>
                  <Switch
                    accessibilityLabel="Atualização periódica"
                    disabled={busy}
                    value={setup.auto}
                    onValueChange={(auto) =>
                      void run(async () => {
                        await configure({ ...setup, auto });
                        if (auto) await automatic();
                      })
                    }
                  />
                </View>
                <Text style={s.small}>
                  Máximo de 4 consultas por banco em 24 h. A autorização é feita
                  no banco. Ao voltar, desbloqueia a app e consulta o estado.
                </Text>
                <Button
                  secondary
                  label="Consultar estado das ligações"
                  disabled={busy}
                  onPress={() => query('status')}
                />
                <Button
                  secondary
                  label="Atualizar catálogo"
                  disabled={busy}
                  onPress={() => query('catalogue')}
                />
              </UI.Card>
            </>
          )}
          {busy && (
            <Text accessibilityLiveRegion="polite" style={s.body}>
              A verificar…
            </Text>
          )}
          {!!message && <UI.ErrorText message={message} />}
        </>
      )}
      {institutions.map((bank) => {
        const x = listed.find((l) => l.bank === bank);
        const supported = current?.supported.includes(bank);
        return (
          <UI.Card key={bank}>
            <Text style={s.heading}>{bank}</Text>
            <Text style={s.small}>
              {x
                ? preview
                  ? 'Simulação'
                  : 'Consentimento até ' + date(x.until)
                : !setup
                  ? 'Por configurar'
                  : !panel
                    ? 'Estado por confirmar'
                    : !supported
                      ? 'Sem correspondência no catálogo pessoal'
                      : 'Sem autorização ativa'}
            </Text>
            {bank === 'Trade Republic' && (
              <Text style={s.small}>
                Apenas liquidez. A descrição pode não estar disponível. Títulos
                e carteira ficam de fora.
              </Text>
            )}
            {!preview && setup && !x && supported && (
              <Button
                disabled={busy}
                label={'Autorizar consulta · ' + bank}
                onPress={() =>
                  Alert.alert(
                    bank,
                    'Autorizar a leitura de saldos e movimentos de contas próprias até 90 dias? O conector pessoal guarda a última consulta cifrada. Não são enviados dados para o inventário.',
                    [
                      { text: 'Agora não' },
                      {
                        text: 'Continuar',
                        onPress: () => query('connect', bank),
                      },
                    ],
                  )
                }
              />
            )}
            {x && (
              <>
                <Text style={s.small}>
                  {x.updated
                    ? 'Última consulta · ' + date(x.updated)
                    : 'Sem consulta · ' + x.count + ' conta(s)'}
                </Text>
                {x.problem && <UI.ErrorText message={messages[x.problem]} />}
                {x.accounts.map((account, i) => (
                  <View key={i} style={{ gap: 6, paddingVertical: 6 }}>
                    <Text style={s.label}>
                      Conta {i + 1} ·{' '}
                      {account.balance
                        ? ['CLAV', 'ITAV'].includes(account.balance.type)
                          ? 'Saldo disponível'
                          : 'Saldo contabilístico'
                        : 'Saldo indisponível'}
                    </Text>
                    {account.balance && (
                      <Text style={s.heading}>{money(account.balance)}</Text>
                    )}
                    {selected === bank && (
                      <>
                        <Text style={s.label}>
                          Movimentos contabilizados · 30 dias
                        </Text>
                        {account.partial && (
                          <Text style={{ color: c.amber }}>
                            Consulta parcial. Apenas a primeira página, até 100
                            movimentos.
                          </Text>
                        )}
                        {!!account.skipped && (
                          <Text style={s.small}>
                            {account.skipped} sem dados suficientes, pendentes
                            ou fora das moedas suportadas.
                          </Text>
                        )}
                        {!!account.duplicates && (
                          <Text style={s.small}>
                            {account.duplicates} referências repetidas
                            excluídas.
                          </Text>
                        )}
                        {!account.rows.length && (
                          <Text style={s.small}>
                            Sem movimentos apresentados.
                          </Text>
                        )}
                        {account.rows.map((r, j) => (
                          <View
                            key={j}
                            style={{
                              paddingVertical: 8,
                              borderBottomWidth: 1,
                              borderColor: c.border,
                            }}
                          >
                            <Text style={s.label}>{r.description}</Text>
                            <Text
                              style={{
                                color: r.minor < 0 ? c.amber : c.primary,
                              }}
                            >
                              {r.date.split('-').reverse().join('/')} ·{' '}
                              {money(r)}
                            </Text>
                          </View>
                        ))}
                      </>
                    )}
                  </View>
                ))}
                {!!x.accounts.length && (
                  <Button
                    secondary
                    label={
                      selected === bank
                        ? 'Ocultar movimentos'
                        : 'Ver movimentos'
                    }
                    onPress={() => select(selected === bank ? null : bank)}
                  />
                )}
                {!preview && (
                  <>
                    <Button
                      disabled={busy || clock < x.next}
                      label={
                        x.next > clock
                          ? 'Nova consulta após ' + date(x.next)
                          : 'Atualizar saldo e movimentos'
                      }
                      onPress={() => query('refresh', bank)}
                    />
                    <Button
                      secondary
                      disabled={busy}
                      label="Revogar acesso"
                      onPress={() =>
                        Alert.alert(
                          'Revogar consulta?',
                          bank +
                            ' · Encerra a sessão de leitura e remove a cópia no conector. A conta no banco permanece inalterada.',
                          [
                            { text: 'Cancelar' },
                            {
                              text: 'Revogar',
                              onPress: () => query('revoke', bank),
                            },
                          ],
                        )
                      }
                    />
                  </>
                )}
              </>
            )}
          </UI.Card>
        );
      })}
      {!preview && setup && (
        <Button
          disabled={busy}
          secondary
          label="Desassociar dispositivo"
          onPress={() =>
            Alert.alert(
              'Remover configuração local?',
              'Revoga primeiro as ligações no banco ou no conector. Esta ação só remove o acesso neste perfil.',
              [
                { text: 'Cancelar' },
                {
                  text: 'Remover',
                  onPress: () =>
                    void run(async () => {
                      await device.remove(scope);
                      await device.remove(scope + '.' + setup.origin.slice(8));
                      configured.current = null;
                      data.current = null;
                      save(null);
                      setPanel(null);
                      edit('');
                      setHash('');
                      select(null);
                    }),
                },
              ],
            )
          }
        />
      )}
    </>
  );
}
