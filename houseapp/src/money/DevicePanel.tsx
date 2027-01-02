import { useState } from 'react';
import { Alert, Text, Linking } from 'react-native';
import { UI, Button } from '../controls';
import { s } from '../inventory/theme';
import { endpoint, type Security } from './device';

type Op =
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
  security,
  busy,
  identify,
  act,
  clear,
}: {
  id: string;
  security: Security | null;
  busy: boolean;
  identify: () => void;
  act: (
    op: Op,
    args: { target?: string; otp?: string; recovery?: string },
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
          <Button
            secondary
            disabled={busy}
            label="Abrir guia do conector"
            onPress={() =>
              void Linking.openURL(endpoint).catch(() =>
                Alert.alert('Guia indisponível'),
              )
            }
          />
          {!id ? (
            <Button
              disabled={busy}
              label="Identificar este dispositivo"
              onPress={identify}
            />
          ) : (
            <>
              <Text style={s.label}>
                Identificação · PAIR_HASH apenas no primeiro registo
              </Text>
              <Text selectable style={s.small}>
                {id}
              </Text>
              <Text style={s.small}>
                Usa apenas contas próprias, Workers Free e Enable Banking
                restrita a AIS. Num segundo dispositivo, compara a identificação
                e aprova no principal. Depois toca em Verificar acesso.
              </Text>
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
                  label="Confirmar plano gratuito e pedir registo"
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
          {security.primary &&
            security.pending.map((target) => (
              <UI.Card key={target}>
                <Text style={s.label}>
                  Pedido de acesso · compara todos os caracteres
                </Text>
                <Text selectable style={s.small}>
                  {target}
                </Text>
                <Button
                  disabled={busy || security.locked}
                  label="Aprovar dispositivo"
                  onPress={() =>
                    Alert.alert(
                      'Confirmar identificação',
                      target +
                        '\nSó aprova se corresponder ao teu novo dispositivo.',
                      [
                        { text: 'Cancelar' },
                        {
                          text: 'Aprovar',
                          onPress: () => command('approve', target),
                        },
                      ],
                    )
                  }
                />
                <Button
                  secondary
                  disabled={busy}
                  label="Recusar"
                  onPress={() => command('deny', target)}
                />
              </UI.Card>
            ))}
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
                  Código de recuperação usado. Configura um novo resumo na
                  Cloudflare.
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
