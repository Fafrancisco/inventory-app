import { activeTicket, type Ticket } from './pairing';
import { endpoint } from './device';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import { identity, eraseKey, sendSigned, type Security } from './device';
import { DevicePanel } from './DevicePanel';
import * as SecureStore from 'expo-secure-store';
import { secureStorage } from '@fafrancisco/auth-expo';

import { UI, Button } from '../controls';
import { s, theme as c } from '../inventory/theme';
import { currentWorkspace } from '../google';
import {
  institutions,
  bankURL,
  demoPanel,
  type Bank,
  type Panel,
  type Action,
} from './ais';
const device = secureStorage(SecureStore);
const messages: Record<string, string> = {
  device:
    'Assinatura não concluída. Usa Android 11 ou superior com biometria forte. Se alteraste a biometria, remove a chave local e volta a registar.',
  pending:
    'Pedido enviado. Aprova no dispositivo principal e volta a verificar o acesso dentro de 10 minutos.',
  limited: 'Demasiadas tentativas. Aguarda alguns minutos.',
  factor:
    'Código inválido, expirado ou já usado. Confirma o relógio e aguarda um código novo.',
  locked: 'Consultas bloqueadas. Verifica o acesso no dispositivo principal.',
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
    [security, secure] = useState<Security | null>(null);
  const setup = security && !security.locked;
  const [fingerprint, setHash] = useState(''),
    [message, say] = useState(''),
    [busy, wait] = useState(false),
    [selected, select] = useState<Bank | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [clock, now] = useState(Date.now);
  const task = useRef(new AbortController());
  const working = useRef(false);
  const alive = () =>
    !task.current.signal.aborted && currentWorkspace()?.scope.userId === uid;
  function clear() {
    setTicket(null);
    setPanel(null);
    select(null);
  }
  async function request(
    action: Parameters<typeof sendSigned>[2],
    args: Parameters<typeof sendSigned>[3],
  ) {
    const response = await sendSigned(
      uid,
      task.current.signal,
      action,
      args,
      (raw) => {
        const r = raw as {
          pushToken?: string;
          problem?: string;
          security?: Security;
          link?: string;
        };
        if (
          action === 'enroll' &&
          r.problem === 'pending' &&
          activeTicket(r, Date.now()) &&
          r.id === fingerprint
        )
          return { waiting: r as Ticket };
        if (r.problem) return { problem: r.problem };
        if (
          !r.security ||
          !Array.isArray(r.security.devices) ||
          !Array.isArray(r.security.pending) ||
          !Array.isArray(r.security.audit)
        )
          throw Error();
        return {
          security: r.security,
          value: decode(raw),
          pushToken: r.pushToken,
        };
      },
    );
    if (!alive()) return;
    if (response.waiting) {
      now(Date.now());
      setTicket(response.waiting);
      return;
    }
    if (response.problem) throw Error(response.problem);
    const state = response.security;
    if (!state || !response.value) throw Error('access');
    now(Date.now());
    setTicket(null);
    secure(state);
    if (
      action === 'pushOn' &&
      response.pushToken &&
      /^[a-f0-9]{64}\.[a-zA-Z0-9_-]{87}$/.test(response.pushToken)
    ) {
      await Linking.openURL(endpoint + '/alerts/#' + response.pushToken);
      if (!alive()) return;
    }
    setHash(state.id);
    if (state.locked) {
      clear();
      return;
    }
    if (response.value.link && action === 'connect') {
      await Linking.openURL(response.value.link);
      return;
    }
    const p = response.value.panel;
    if (!p) throw Error('provider');
    setPanel((prev) => ({
      ...p,
      links: p.links.map((l) => {
        const prior = prev?.links.find((b) => b.bank === l.bank);
        return !l.problem &&
          !l.accounts.length &&
          prior &&
          prior.until === l.until &&
          prior.updated === l.updated
          ? { ...l, accounts: prior.accounts }
          : l;
      }),
    }));
    now(Date.now());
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
        if (['access', 'locked', 'pending'].includes(code)) {
          secure(null);
          if (!ticket || code !== 'access') clear();
        }
      }
    } finally {
      working.current = false;
      if (alive()) wait(false);
    }
  }
  useEffect(() => {
    const ctrl = new AbortController();
    task.current = ctrl;
    if (!demo) {
      void identity(uid)
        .then((info) => {
          if (!ctrl.signal.aborted && alive()) setHash(info.id);
        })
        .catch(() => {});
      const legacy = 'house.lab.ais.v1.' + uid;
      void device
        .read(legacy)
        .then(async (v) => {
          if (v) {
            const cfg = JSON.parse(v);
            if (
              typeof cfg.origin === 'string' &&
              /^https:\/\/[a-z0-9.-]+$/.test(cfg.origin)
            )
              await device.remove(legacy + '.' + cfg.origin.slice(8));
            await device.remove(legacy);
          }
        })
        .catch(() => {});
    }
    const timer = setInterval(() => now(Date.now()), 30000);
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
        await request(action, { bank });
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
          <DevicePanel
            id={fingerprint}
            ticket={ticket}
            clock={clock}
            busy={busy}
            security={security}
            clear={clear}
            identify={() =>
              void run(async () => {
                const info = await identity(uid);
                if (alive()) setHash(info.id);
              })
            }
            act={(op, args) => void run(() => request(op, args))}
          />
          {setup && (
            <UI.Card>
              <Text style={s.small}>
                Os saldos e movimentos ficam apenas neste ecrã. Até quatro
                consultas por banco em 24 h. Ao voltar do banco, verifica o
                acesso e atualiza o saldo.
              </Text>
              <Button
                secondary
                disabled={busy}
                label="Validar conector e atualizar catálogo"
                onPress={() => query('catalogue')}
              />
            </UI.Card>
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
                    'Autorizar a leitura de saldos e movimentos de contas próprias até 90 dias? Os resultados ficam apenas neste ecrã. Não são enviados dados para o inventário.',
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
                            ' · Encerra a sessão de leitura e remove a sessão do conector. A conta no banco permanece inalterada.',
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
      {!preview && (
        <Button
          disabled={busy}
          secondary
          label="Eliminar chave local"
          onPress={() =>
            Alert.alert(
              'Remover configuração local?',
              'Revoga o dispositivo no principal antes de apagar a chave. Se este for o principal, precisarás do autenticador e do código de recuperação. Os consentimentos bancários continuam ativos.',
              [
                { text: 'Cancelar' },
                {
                  text: 'Remover',
                  onPress: () =>
                    void run(async () => {
                      await eraseKey(uid);
                      secure(null);
                      clear();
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
