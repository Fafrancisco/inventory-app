import { useEffect, useRef, useState } from 'react';
import { Text, AppState, View } from 'react-native';
import { Button, UI } from '../controls';
import { s } from '../inventory/theme';
import { endpoint } from './device';
import { checkPhase, type Desktop, type Route } from './authorize';
import type { Bank } from './ais';
export function Choices({
  bank,
  busy,
  start,
}: {
  bank: Bank;
  busy: boolean;
  start: (r: Route) => void;
}) {
  const [expanded, toggle] = useState(false);
  if (!expanded)
    return (
      <Button
        disabled={busy}
        label={'Autorizar consulta · ' + bank}
        onPress={() => toggle(true)}
      />
    );
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.label}>Onde queres autorizar?</Text>
      <Text style={s.small}>
        Apenas leitura de saldos e movimentos por até 90 dias. O banco pode
        exigir a sua app mesmo ao abrir o navegador.
      </Text>
      <Button
        disabled={busy}
        label="Computador"
        onPress={() => start('desktop')}
      />
      <Button
        secondary
        disabled={busy}
        label="Navegador do telemóvel"
        onPress={() => start('browser')}
      />
      <Button
        secondary
        disabled={busy}
        label="Aplicação do banco"
        onPress={() => start('app')}
      />
      <Button
        secondary
        disabled={busy}
        label="Agora não"
        onPress={() => toggle(false)}
      />
    </View>
  );
}
const time = (t: number) =>
  new Date(t).toLocaleTimeString('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
export function Computer({
  session,
  busy,
  finish,
  cancel,
}: {
  session: Desktop;
  busy: boolean;
  finish: (ok: boolean) => void;
  cancel: () => void;
}) {
  const [claimed, mark] = useState(!session.code),
    [offline, warn] = useState(false),
    [clock, tick] = useState(Date.now);
  const callback = useRef(finish);
  useEffect(() => {
    callback.current = finish;
  }, [finish]);
  useEffect(() => {
    if (busy) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      if (ctrl.signal.aborted) return;
      if (Date.now() >= session.until) {
        callback.current(false);
        return;
      }
      if (AppState.currentState === 'active') {
        try {
          const phase = await checkPhase(session.watch, ctrl.signal);
          if (ctrl.signal.aborted) return;
          warn(false);
          tick(Date.now());
          if (phase === 'done' || phase === 'closed') {
            callback.current(phase === 'done');
            return;
          }
          if (phase === 'claimed') mark(true);
        } catch {
          if (!ctrl.signal.aborted) warn(true);
        }
      }
      if (!ctrl.signal.aborted) timer = setTimeout(poll, 7000);
    };
    void poll();
    const clockTimer = setInterval(() => tick(Date.now()), 1000);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
      clearInterval(clockTimer);
    };
  }, [session.watch, session.until, busy]);
  return (
    <UI.Card>
      <Text style={s.heading}>Computador · {session.bank}</Text>
      {claimed ? (
        <Text style={s.body}>
          Código aceite. Conclui a autorização no computador até às{' '}
          {time(session.until)}.
        </Text>
      ) : clock < session.expires ? (
        <>
          <Text style={s.small}>
            No teu computador, abre este endereço e introduz o código.
          </Text>
          <Text selectable style={s.label}>
            {endpoint + '/pc'}
          </Text>
          <Text style={[s.heading, { letterSpacing: 2, textAlign: 'center' }]}>
            {session.code.match(/.{4}/g)?.join(' ')}
          </Text>
          <Text style={s.small}>
            Válido até às {time(session.expires)} · uso único. Não partilhes o
            código nem uma captura deste ecrã.
          </Text>
        </>
      ) : (
        <Text style={s.small}>A verificar se o código foi usado a tempo…</Text>
      )}
      <Text style={s.small} accessibilityLiveRegion="polite">
        {offline
          ? 'Sem resposta. A tentar novamente…'
          : 'A aguardar confirmação. Se o LAB bloquear, volta a Finanças → Bancos.'}
      </Text>
      <Button
        disabled={busy}
        secondary
        label="Cancelar pedido"
        onPress={cancel}
      />
    </UI.Card>
  );
}
