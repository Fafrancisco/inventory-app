import { PersonalVault } from './PersonalVault';
import type { Folders } from './archive';
import { Multibank } from './Multibank';
import { updateHistory, clearHistory } from './history';
import type { History } from './consolidate';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import { Choices, Computer } from './Authorization';
import { desktopInfo, launch, type Desktop } from './authorize';
import { pending as pendingFile } from './picker';
import { BankRows, BalanceInfo } from './BankRows';
import { restore, purgeBanks } from './bankMemory';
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
  manualDeadline,
  bankURL,
  demoPanel,
  type Rejection,
  type Bank,
  type Panel,
  type Action,
} from './ais';
const causes: Record<Rejection, string> = {
  pending: 'pendentes',
  status: 'sem estado contabilizado confirmado',
  date: 'sem data válida',
  amount: 'com montante ausente ou sem conversão exata para cêntimos',
  currency: 'em moeda não suportada',
  direction: 'sem indicação de débito ou crédito',
  conflict: 'com referências em conflito',
};
const device = secureStorage(SecureStore);
const messages: Record<string, string> = {
  browser: 'Não foi possível abrir o navegador. Tenta pelo computador.',
  budget: 'Algumas contas precisam de uma consulta manual.',
  unregistered: 'Este dispositivo ainda não está associado ou foi revogado.',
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
  quota: 'O banco ou a Enable Banking limitou a última consulta.',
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
    new Set(r.links.map((l) => l.bank)).size !== r.links.length ||
    !Array.isArray(r.supported) ||
    r.links.length > 3
  )
    throw Error();
  for (const x of r.links) {
    if (
      !institutions.includes(x.bank) ||
      ![x.updated, x.next, x.until, x.count].every(Number.isSafeInteger) ||
      !Array.isArray(x.accounts) ||
      x.count < 1 ||
      x.count > 8 ||
      (x.accounts.length > 0 && x.accounts.length !== x.count) ||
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
      if (
        a.rejected &&
        Object.entries(a.rejected).some(
          ([k, n]) =>
            !Object.hasOwn(causes, k) || !Number.isSafeInteger(n) || n < 0,
        )
      )
        throw Error();
      if (
        a.diagnostic &&
        !['ok', 'invalid', 'empty', 'multiple', 'unsupported'].includes(
          a.diagnostic,
        )
      )
        throw Error();
      for (const v of [
        ...a.rows,
        ...(a.balance ? [a.balance] : []),
        ...(a.otherBalance ? [a.otherBalance] : []),
      ])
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
export function Banks({
  uid,
  compact = false,
}: {
  uid: string;
  compact?: boolean;
}) {
  const [folders, change] = useState<Folders>({});
  const [history, saveHistory] = useState<History>({}),
    [warning, report] = useState(false),
    [version, increment] = useState(0);
  const demo = uid === 'demo';
  const [preview, show] = useState(demo),
    [panel, setPanel] = useState<Panel | null>(null),
    [security, secure] = useState<Security | null>(null);
  const setup = security && !security.locked;
  const [details, explain] = useState(false);
  const [manage, manageDevices] = useState(false);
  const [checking, check] = useState(!demo),
    [configure, showSetup] = useState(false),
    [known, remember] = useState(false);
  const marker = 'house.lab.ais.recognized.' + uid;
  const [fingerprint, setHash] = useState(''),
    [message, say] = useState(''),
    [busy, wait] = useState(false),
    [selected, select] = useState<Bank | null>(null);
  const [pc, setPC] = useState<Desktop | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [clock, now] = useState(Date.now);
  useEffect(() => {
    const next = Math.min(
      ...(panel?.links
        .flatMap((l) => [manualDeadline(l), l.until, l.updated + 21600000])
        .filter((t) => t > clock) ?? []),
    );
    if (!Number.isFinite(next) || next - clock > 30000) return;
    const timeout = setTimeout(
      () => now(Date.now()),
      Math.max(1, next - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [panel, clock]);
  const task = useRef(new AbortController());
  const working = useRef(false);
  const alive = () =>
    !task.current.signal.aborted && currentWorkspace()?.scope.userId === uid;
  function clear() {
    setPC(null);
    setTicket(null);
    setPanel(null);
    change({});
    saveHistory({});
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
          notice?: string;
          pushToken?: string;
          problem?: string;
          security?: Security;
          link?: string;
          desktop?: unknown;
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
          value:
            action === 'connect' && args.route === 'desktop'
              ? undefined
              : decode(raw),
          desktop:
            action === 'connect' && args.route === 'desktop'
              ? desktopInfo(r.desktop, args.bank)
              : action === 'open' && r.desktop
                ? desktopInfo(r.desktop)
                : null,
          notice: r.notice,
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
    if (response.problem === 'unregistered') {
      if (activeTicket(ticket, Date.now())) {
        say(messages.pending);
        return;
      }
      purgeBanks();
      secure(null);
      clear();
      remember(false);
      showSetup(true);
      void device.remove(marker).catch(() => {});
      return;
    }
    if (response.problem) throw Error(response.problem);
    const state = response.security;
    if (!state || (!response.value && !response.desktop)) throw Error('access');
    now(Date.now());
    setTicket(null);
    if (
      !/^[a-f0-9]{64}$/.test(state.id) ||
      !state.devices.includes(state.id) ||
      (fingerprint && state.id !== fingerprint)
    )
      throw Error('access');
    secure(state);
    remember(true);
    showSetup(false);
    void device.write(marker, state.id).catch(() => {});
    if (response.notice && Object.hasOwn(messages, response.notice))
      say(messages[response.notice]);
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
      purgeBanks();
      clear();
      return;
    }
    if (action === 'connect' || action === 'open' || action === 'cancelPC')
      setPC(response.desktop ?? null);
    if (action === 'connect' && response.desktop) return;
    if (!response.value) throw Error('provider');
    if (response.value.link && action === 'connect') {
      await launch(response.value.link, args.route);
      return;
    }
    const p = response.value.panel;
    if (!p) throw Error('provider');
    const authorized = new Map<Bank, string>();
    for (const link of p.links) {
      const key = (link as typeof link & { viewKey?: string }).viewKey;
      if (
        (action === 'open' || action === 'refresh') &&
        key &&
        /^[a-f0-9]{64}$/.test(key)
      )
        authorized.set(
          link.bank,
          await digestStringAsync(CryptoDigestAlgorithm.SHA256, key),
        );
    }
    await restore(p, state.id, alive);
    if (!alive()) return;
    decode(p);
    if (p.links.length || action === 'revoke' || action === 'open') {
      try {
        const result = await updateHistory(p, uid, state.id, authorized, alive);
        if (!alive()) return;
        report(result.failed);
        saveHistory((previous) => {
          const next = { ...result.history };
          for (const l of p.links) {
            const old = previous[l.bank];
            if (
              !l.problem &&
              action !== 'open' &&
              action !== 'refresh' &&
              !authorized.has(l.bank) &&
              old &&
              old.updated === l.updated &&
              old.until === l.until
            )
              next[l.bank] = old;
          }
          return next;
        });
      } catch {
        if (alive()) {
          report(true);
          saveHistory({});
        }
      }
    } else saveHistory({});
    if (!alive()) return;
    decode(p);
    setPanel((prev) => ({
      ...p,
      links: p.links.map((l) => {
        const prior = prev?.links.find((b) => b.bank === l.bank);
        return !l.problem &&
          !l.accounts.length &&
          action !== 'open' &&
          action !== 'refresh' &&
          prior &&
          prior.until === l.until &&
          prior.updated === l.updated
          ? { ...l, accounts: prior.accounts }
          : l;
      }),
    }));
    if (
      pendingFile?.uid === uid &&
      pendingFile.scope &&
      !pendingFile.scope.startsWith('annual.') &&
      pendingFile.expires > Date.now()
    )
      select('Trade Republic');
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
          purgeBanks();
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
      void (async () => {
        try {
          const info = await identity(uid);
          const prior = await device.read(marker).catch(() => null);
          if (ctrl.signal.aborted || !alive()) return;
          setHash(info.id);
          remember(prior === info.id);
          if (prior && prior !== info.id) {
            purgeBanks();
            showSetup(true);
            return;
          }
          await run(() => request('open', {}));
        } catch {
          if (!ctrl.signal.aborted && alive()) say(messages.device);
        } finally {
          if (!ctrl.signal.aborted && alive()) check(false);
        }
      })();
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
  const listed =
    current?.links
      .filter((b) => b.until > clock)
      .map((b) =>
        b.problem || b.updated + 21600000 <= clock ? { ...b, accounts: [] } : b,
      ) ?? [];
  const overview = (
    <Multibank
      key={JSON.stringify([
        preview,
        ...listed.map((l) => [l.bank, l.until, l.accounts.map((a) => a.scope)]),
      ])}
      folders={preview ? {} : folders}
      links={listed}
      uid={preview ? 'demo' : uid}
      device={fingerprint}
      history={preview ? {} : history}
      version={version}
      compact={compact}
    />
  );
  if (compact)
    return (
      <>
        {checking || busy ? (
          <Text style={s.body}>A consultar os bancos…</Text>
        ) : listed.length ? (
          overview
        ) : (
          <Text style={s.body}>
            {message ||
              'Sem consultas disponíveis. Verifica as ligações em Bancos.'}
          </Text>
        )}
        {!!listed.length && !!message && <UI.ErrorText message={message} />}
        {warning && (
          <Text style={s.small}>
            Não foi possível guardar todo o histórico.
          </Text>
        )}
      </>
    );
  const query = (action: Action, bank?: Bank) => {
    if (setup)
      void run(async () => {
        await request(action, { bank });
      });
  };
  return (
    <>
      {listed.length ? overview : <Text style={s.heading}>Os meus bancos</Text>}
      {!preview && setup && !checking && fingerprint && panel && (
        <PersonalVault
          uid={uid}
          device={fingerprint}
          links={listed}
          history={history}
          folders={folders}
          change={change}
        />
      )}
      {warning && !preview && (
        <Text style={s.small}>
          Histórico local indisponível ou incompleto. Mantêm-se os dados
          disponíveis da consulta.
        </Text>
      )}
      {!demo && (
        <Button
          secondary
          disabled={busy || !!pc}
          label={preview ? 'Voltar à área pessoal' : 'Ver demonstração'}
          onPress={() => {
            change({});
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
          {setup && (
            <Button
              secondary
              disabled={busy}
              label={
                manage
                  ? 'Fechar gestão de dispositivos'
                  : security.pending.length
                    ? 'Pedidos de acesso · ' + security.pending.length
                    : 'Dispositivo autorizado · Gerir'
              }
              onPress={() => manageDevices(!manage)}
            />
          )}
          {setup && !manage && !security.pending.length ? null : !security &&
            !configure &&
            !ticket ? (
            <UI.Card>
              <Text style={s.heading}>
                {checking
                  ? 'A abrir Bancos…'
                  : known
                    ? 'Dispositivo reconhecido'
                    : 'Acesso aos bancos'}
              </Text>
              {!checking && (
                <>
                  <Text style={s.body}>
                    Confirma a biometria para abrir as ligações existentes.
                  </Text>
                  <Button
                    disabled={busy}
                    label="Tentar novamente"
                    onPress={() => void run(() => request('open', {}))}
                  />
                  <Button
                    secondary
                    disabled={busy}
                    label="Configurar ou recuperar dispositivo"
                    onPress={() => showSetup(true)}
                  />
                </>
              )}
            </UI.Card>
          ) : (
            <DevicePanel
              id={fingerprint}
              ticket={ticket}
              clock={clock}
              busy={busy}
              security={security}
              clear={() => {
                purgeBanks();
                clear();
                secure(null);
              }}
              identify={() =>
                void run(async () => {
                  const info = await identity(uid);
                  if (alive()) setHash(info.id);
                })
              }
              act={(op, args) =>
                void run(() =>
                  request(op === 'status' && !security ? 'open' : op, args),
                )
              }
            />
          )}
          {setup && (
            <Button
              secondary
              label={
                details
                  ? 'Ocultar detalhes'
                  : 'Consultas e revogação de acessos'
              }
              onPress={() => explain(!details)}
            />
          )}
          {setup && (details || manage || !panel?.supported.length) && (
            <UI.Card>
              <Text style={s.small}>
                Ao abrir, até 4 consultas automáticas bem-sucedidas por banco em
                24 h. O acesso é revalidado ao abrir. O histórico fica cifrado
                neste dispositivo até 180 dias de movimentos por ligação, com um
                máximo de 3000 por conta. As consultas abrangem os últimos 30
                dias. A renovação pode iniciar um novo histórico.
              </Text>
              <Text style={s.small}>
                Atualizar manualmente não gasta esta quota. Aplicam-se os
                limites do banco e da Enable Banking. Para identificar o pedido
                manual, enviamos à Enable Banking o IP e dados técnicos do
                cliente.
              </Text>
              <Button
                secondary
                label="Apagar histórico multibanco local"
                disabled={busy}
                onPress={() =>
                  Alert.alert(
                    'Apagar histórico local?',
                    'Os dados do banco e as notas não são alterados. Uma nova consulta volta a guardar os dados recebidos.',
                    [
                      { text: 'Cancelar' },
                      {
                        text: 'Apagar',
                        onPress: () =>
                          void run(async () => {
                            await clearHistory(uid, fingerprint, alive);
                            if (alive()) {
                              saveHistory({});
                              report(false);
                              purgeBanks();
                              clear();
                              say(
                                'Histórico apagado. Volta a abrir Bancos para consultar.',
                              );
                            }
                          }),
                      },
                    ],
                  )
                }
              />
              {(manage || !panel?.supported.length) && (
                <Button
                  secondary
                  disabled={busy}
                  label="Atualizar catálogo manualmente"
                  onPress={() => query('catalogue')}
                />
              )}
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
      {[...institutions]
        .sort(
          (a, b) =>
            Number(listed.some((x) => x.bank === b)) -
            Number(listed.some((x) => x.bank === a)),
        )
        .map((bank) => {
          const x = listed.find((l) => l.bank === bank);
          const retryAt = x ? manualDeadline(x) : 0;
          const supported = current?.supported.includes(bank);
          return (
            <UI.Card key={bank} style={{ gap: 12 }}>
              <View style={s.row}>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor:
                      bank === 'ActivoBank'
                        ? '#164992'
                        : bank === 'Bankinter'
                          ? '#d95300'
                          : '#17191a',
                  }}
                >
                  <Text
                    style={{
                      color: '#ffffff',
                      fontWeight: '900',
                      fontSize: 19,
                    }}
                  >
                    {bank === 'ActivoBank'
                      ? 'A'
                      : bank === 'Bankinter'
                        ? 'bk'
                        : 'TR'}
                  </Text>
                </View>
                <View style={s.grow}>
                  <Text style={s.heading}>{bank}</Text>
                  <Text style={s.small}>
                    {x
                      ? preview
                        ? 'Simulação'
                        : 'Consentimento até ' + date(x.until)
                      : !setup
                        ? checking
                          ? 'A verificar…'
                          : security?.locked
                            ? 'Consultas bloqueadas'
                            : configure
                              ? 'Por configurar'
                              : 'Aguardando confirmação'
                        : !panel
                          ? 'Estado por confirmar'
                          : !supported
                            ? 'Sem correspondência no catálogo pessoal'
                            : 'Sem autorização ativa'}
                  </Text>
                </View>
              </View>
              {bank === 'Trade Republic' && (
                <Text style={s.small}>
                  Apenas liquidez. A descrição pode não estar disponível.
                  Títulos e carteira ficam de fora.
                </Text>
              )}
              {!preview && setup && !x && supported && !pc && (
                <Choices
                  bank={bank}
                  busy={busy}
                  start={(route) =>
                    void run(() => request('connect', { bank, route }))
                  }
                />
              )}
              {!preview && setup && pc && pc.bank === bank && (
                <Computer
                  key={pc.watch}
                  session={pc}
                  busy={busy}
                  cancel={() =>
                    void run(() =>
                      request('cancelPC', { bank, ticket: pc.watch }),
                    )
                  }
                  finish={(ok) => {
                    if (!alive() || working.current) return;
                    setPC(null);
                    if (ok) void run(() => request('open', {}));
                    else
                      say(
                        'O pedido terminou sem confirmação. Volta a abrir Bancos para verificar a ligação ou inicia um novo pedido.',
                      );
                  }}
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
                    <View
                      key={i}
                      style={{
                        gap: 6,
                        padding: 10,
                        borderRadius: 14,
                        backgroundColor: c.soft,
                      }}
                    >
                      <Text style={s.label}>
                        Conta {i + 1} ·{' '}
                        {account.balance
                          ? ['CLAV', 'ITAV'].includes(account.balance.type)
                            ? 'Saldo disponível'
                            : 'Saldo contabilístico'
                          : account.otherBalance
                            ? 'Saldo indicativo'
                            : 'Saldo indisponível'}
                      </Text>
                      {account.balance && (
                        <Text style={s.heading}>{money(account.balance)}</Text>
                      )}
                      <BalanceInfo a={account} />
                      {selected === bank && (
                        <>
                          <Text style={s.label}>
                            Movimentos contabilizados · 30 dias
                          </Text>
                          {account.partial && (
                            <Text style={{ color: c.amber }}>
                              Consulta parcial. Apenas a primeira página, até
                              100 movimentos.
                            </Text>
                          )}
                          <Text style={s.small}>
                            {account.rows.length} apresentados ·{' '}
                            {account.skipped} excluídos
                          </Text>
                          {account.skipped > 0 &&
                            (account.rejected ? (
                              Object.entries(account.rejected).map(([k, n]) => (
                                <Text key={k} style={s.small}>
                                  {n} {causes[k as Rejection]}
                                </Text>
                              ))
                            ) : (
                              <Text style={s.small}>
                                Atualiza o saldo e os movimentos para ver o
                                motivo das exclusões.
                              </Text>
                            ))}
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
                          <BankRows
                            changed={() => increment((n) => n + 1)}
                            key={[
                              uid,
                              fingerprint,
                              bank,
                              account.scope,
                              i,
                              x.updated,
                              preview,
                            ].join('.')}
                            a={account}
                            uid={uid}
                            device={fingerprint}
                            bank={bank}
                            preview={preview}
                          />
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
                      {!x.accounts.length && !!x.updated && !x.problem && (
                        <Text style={s.small}>
                          A consulta anterior já não está em memória. Podes
                          atualizar manualmente quando estiver disponível.
                        </Text>
                      )}
                      <Button
                        disabled={busy || clock < retryAt}
                        label={
                          retryAt > clock
                            ? 'Limite externo até ' + date(retryAt)
                            : 'Atualizar saldo e movimentos'
                        }
                        onPress={() => query('refresh', bank)}
                      />
                      {(manage || details) && (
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
                      )}
                    </>
                  )}
                </>
              )}
            </UI.Card>
          );
        })}
      {!preview && (manage || configure) && (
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
                      purgeBanks();
                      remember(false);
                      showSetup(true);
                      await device.remove(marker).catch(() => {});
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
