import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import { Button } from './inventory/ui';
import { s } from './inventory/theme';
export function LabUpdates() {
  const { isUpdatePending, isChecking, isDownloading } = Updates.useUpdates();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const enabled =
    Updates.isEnabled &&
    Updates.channel === 'lab' &&
    Updates.runtimeVersion === 'house-lab-014';
  async function check() {
    if (busy || !enabled) return;
    setBusy(true);
    try {
      setMessage('A procurar atualizações…');
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable || result.isRollBackToEmbedded) {
        setMessage('A descarregar…');
        await Updates.fetchUpdateAsync();
        setMessage('Atualização descarregada.');
      } else setMessage('O LAB está atualizado.');
    } catch {
      setMessage(
        'Não foi possível verificar. Confirma a ligação e tenta novamente.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.heading}>Atualizações</Text>
      <Text style={s.body}>
        {enabled
          ? 'Canal LAB · Verificação automática ao abrir.'
          : 'Atualizações indisponíveis nesta compilação.'}
      </Text>
      <Text style={s.small}>
        {Updates.isEmbeddedLaunch
          ? 'Versão incluída no APK'
          : 'OTA ativa · ' + Updates.updateId?.slice(0, 8)}
      </Text>
      {isUpdatePending ? (
        <Button
          label="Reiniciar e aplicar"
          onPress={() =>
            Alert.alert(
              'Aplicar atualização?',
              'Guarda primeiro as alterações em curso.',
              [
                { text: 'Agora não' },
                {
                  text: 'Reiniciar',
                  onPress: () =>
                    void Updates.reloadAsync().catch(() =>
                      setMessage('Fecha e volta a abrir o LAB.'),
                    ),
                },
              ],
            )
          }
        />
      ) : (
        <Button
          secondary
          disabled={!enabled || busy || isChecking || isDownloading}
          label={isDownloading ? 'A descarregar…' : 'Procurar atualizações'}
          onPress={() => void check()}
        />
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={s.small}>
          {message}
        </Text>
      )}
    </View>
  );
}
