import { Requests, Waiting } from './PairingViews';
import { activeTicket, type Ticket } from './pairing';
import { useState } from 'react';
import { Alert, Text, Linking } from 'react-native';
import { UI, Button } from '../controls';
import { s } from '../inventory/theme';
import { endpoint, type Security } from './device';

type Op =
  | 'pushOn'
  | 'pushOff'
  | 'enroll'
  | 'recover'
  | 'freeze'
  | 'resume'
  | 'approve'
  | 'deny'
  | 'remove'
  | 'status';
export function DevicePanel({
  id,
  ticket,
  clock,
  security,
  busy,
  identify,
  act,
  clear,
}: {
  id: string;
  ticket: Ticket | null;
  clock: number;
  security: Security | null;
  busy: boolean;
  identify: () => void;
  act: (
    op: Op,
    args: { ticket?: string; target?: string; otp?: string; recovery?: string },
  ) => void;
  clear: () => void;
}) {
  const [otp, setOtp] = useState(''),
    [code, setCode] = useState(''),
    [recovery, recover] = useState(false),
    [expanded, expand] = useState(false);
  const otpField = (
    <UI.Field
      label="Autenticador do LAB · 6 dígitos"
      value={otp}
      keyboardType="number-pad"
      secureTextEntry
      autoCorrect={false}
      maxLength={6}
      onChangeText={setOtp}
    />
  );
  function command(op: Op, target?: string) {
    const args =
      op === 'recover'
        ? { otp, recovery: code.trim().toLowerCase() }
        : op === 'enroll' || op === 'resume'
          ? { otp }
          : target
            ? { target }
            : {};
    setCode('');
    setOtp('');
    act(op, args);
  }
  const valid = /^\d{6}$/.test(otp);
  return (
    <UI.Card>
      <Text style={s.heading}>Segurança · Dispositivos</Text>
      {!security ? (
        <>
          <Text style={s.body}>
            Cada pedido exige biometria forte. Usa o mesmo perfil Google e um
            autenticador independente para registar ou recuperar um dispositivo.
          </Text>
          {!id ? (
            <Button
              disabled={busy}
              label="Identificar este dispositivo"
              onPress={identify}
            />
          ) : (
            <>
              {activeTicket(ticket, clock) ? (
                <Waiting ticket={ticket} />
              ) : (
                <>
                  {ticket && (
                    <Text style={s.body}>
                      Pedido expirado. Pede um novo registo.
                    </Text>
                  )}
                  <Text style={s.small}>Dispositivo · …{id.slice(-8)}</Text>
                  <Button
                    secondary
                    disabled={busy}
                    label="Configurar Cloudflare · primeira vez"
                    onPress={() =>
                      void Linking.openURL(endpoint + '/#' + id).catch(() =>
                        Alert.alert('Assistente indisponível'),
                      )
                    }
                  />
                  <Text style={s.small}>
                    Só o primeiro dispositivo precisa do assistente. Nos
                    seguintes, pede o registo para mostrar o QR e avisar o
                    principal.
                  </Text>
                </>
              )}
              <Button
                disabled={busy}
                secondary
                label="Verificar acesso"
                onPress={() => command('status')}
              />
              {otpField}
              {recovery ? (
                <>
                  <UI.Field
                    label="Código de recuperação de utilização única"
                    value={code}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    maxLength={64}
                    onChangeText={setCode}
                  />
                  <Button
                    disabled={
                      busy || !valid || !/^[a-f0-9]{32}$/i.test(code.trim())
                    }
                    label="Recuperar acesso"
                    onPress={() =>
                      Alert.alert(
                        'Substituir todos os dispositivos?',
                        'A recuperação revoga todas as chaves anteriores e consome o código. As consultas ficam bloqueadas até reabrires com outro código do autenticador.',
                        [
                          { text: 'Cancelar' },
                          {
                            text: 'Recuperar',
                            onPress: () => command('recover'),
                          },
                        ],
                      )
                    }
                  />
                </>
              ) : (
                <Button
                  disabled={busy || !valid}
                  label="Registar ou associar dispositivo"
                  onPress={() => command('enroll')}
                />
              )}
              <Button
                disabled={busy}
                secondary
                label={
                  recovery
                    ? 'Voltar ao registo'
                    : 'Perdi o dispositivo principal'
                }
                onPress={() => {
                  recover(!recovery);
                  setCode('');
                  setOtp('');
                }}
              />
            </>
          )}
        </>
      ) : (
        <>
          <Text style={s.body}>
            {security.locked
              ? 'Consultas bloqueadas'
              : security.primary
                ? 'Dispositivo principal'
                : 'Dispositivo autorizado'}{' '}
            · {security.id.slice(0, 16)}
          </Text>
          <Button
            secondary
            disabled={busy}
            label="Verificar dispositivos e pedidos"
            onPress={() => command('status')}
          />
          {security.primary && !security.locked && (
            <>
              <Requests
                busy={busy}
                requests={(security.requests ?? []).filter((r) =>
                  activeTicket(r, clock),
                )}
                answer={(op, r) => act(op, { target: r.id, ticket: r.ticket })}
              />
              <Button
                secondary
                disabled={busy}
                label={
                  security.pushEnabled
                    ? 'Desativar avisos'
                    : 'Ativar avisos no Chrome'
                }
                onPress={() =>
                  command(security.pushEnabled ? 'pushOff' : 'pushOn')
                }
              />
              <Text style={s.small}>
                Os avisos são opcionais. Depois de os ativares no Chrome,
                verifica os pedidos aqui.
              </Text>
            </>
          )}
          {!security.locked ? (
            <Button
              disabled={busy}
              label="Bloquear todas as consultas"
              onPress={() =>
                Alert.alert(
                  'Bloquear imediatamente?',
                  'Cancela pedidos pendentes. Os consentimentos bancários continuam ativos. Para os terminar, revoga cada banco.',
                  [
                    { text: 'Cancelar' },
                    { text: 'Bloquear', onPress: () => command('freeze') },
                  ],
                )
              }
            />
          ) : security.primary ? (
            <>
              {otpField}
              <Button
                disabled={!valid || busy}
                label="Reabrir consultas"
                onPress={() => command('resume')}
              />
            </>
          ) : null}
          <Button
            secondary
            label={
              expanded
                ? 'Ocultar dispositivos e atividade'
                : 'Ver dispositivos e atividade'
            }
            onPress={() => expand(!expanded)}
          />
          {expanded && (
            <>
              {security.devices.map((d, i) => (
                <UI.Card key={d}>
                  <Text selectable style={s.small}>
                    {i === 0
                      ? 'Principal'
                      : d === security.id
                        ? 'Este dispositivo'
                        : 'Autorizado'}{' '}
                    · {d}
                  </Text>
                  {i > 0 && security.primary && (
                    <Button
                      secondary
                      disabled={busy}
                      label="Revogar dispositivo"
                      onPress={() =>
                        Alert.alert('Revogar acesso?', d, [
                          { text: 'Cancelar' },
                          {
                            text: 'Revogar',
                            onPress: () => command('remove', d),
                          },
                        ])
                      }
                    />
                  )}
                </UI.Card>
              ))}
              {!security.recoveryReady && (
                <Text style={s.body}>
                  Código de recuperação usado. Guarda um novo resumo no Worker
                  antes de precisares de recuperar outra vez.
                </Text>
              )}
              <Button secondary label="Limpar dados do ecrã" onPress={clear} />
              {security.audit.map((a, i) => (
                <Text style={s.small} key={i}>
                  {new Date(a.time).toLocaleString('pt-PT')} · {a.event} ·{' '}
                  {a.id.slice(0, 12)}
                </Text>
              ))}
            </>
          )}
        </>
      )}
    </UI.Card>
  );
}
