import { memo, useState, useRef } from 'react';
import { Text, View, Alert } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { toQR } from 'toqr';
import { UI, Button } from '../controls';
import { s } from '../inventory/theme';
import { match, payload, short, activeTicket, type Ticket } from './pairing';
const QR = memo(function QR({ value }: { value: string }) {
  const bits = toQR(value),
    n = Math.sqrt(bits.length);
  return (
    <View
      style={{ alignSelf: 'center', padding: 24, backgroundColor: 'white' }}
      accessible
      accessibilityLabel="QR de associação"
    >
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: 6 * n, height: 6 }}>
          {Array.from({ length: n }, (_, j) =>
            bits[n * i + j] ? (
              <View
                key={j}
                style={{
                  position: 'absolute',
                  left: 6 * j,
                  width: 6,
                  height: 6,
                  backgroundColor: 'black',
                }}
              />
            ) : null,
          )}
        </View>
      ))}
    </View>
  );
});
export function Waiting({ ticket }: { ticket: Ticket }) {
  return (
    <>
      <Text style={s.heading}>Pedido · {short(ticket)}</Text>
      <QR value={payload(ticket)} />
      <Text style={s.body}>
        {ticket.notified ? 'Aviso enviado. ' : ''}No principal, verifica os
        pedidos e lê este QR ou compara os oito caracteres. Aprova até às{' '}
        {new Date(ticket.until).toLocaleTimeString('pt-PT')}. Depois verifica o
        acesso aqui.
      </Text>
    </>
  );
}
export function Requests({
  requests,
  busy,
  answer,
}: {
  requests: Ticket[];
  busy: boolean;
  answer: (op: 'approve' | 'deny', r: Ticket) => void;
}) {
  const [open, show] = useState(false),
    scanning = useRef(false);
  const [selected, confirm] = useState<Ticket | null>(null);
  const [, ask] = useCameraPermissions();
  function close() {
    scanning.current = false;
    show(false);
  }
  async function scan() {
    try {
      if ((await ask()).granted) {
        confirm(null);
        scanning.current = true;
        show(true);
        return;
      }
    } catch {}
    Alert.alert(
      'Câmara indisponível',
      'Podes comparar os oito caracteres nos dois ecrãs.',
    );
  }
  if (!requests.length) return null;
  return (
    <>
      <Button
        disabled={busy}
        label="Ler QR do novo dispositivo"
        onPress={() => void scan()}
      />
      {open && (
        <View>
          <CameraView
            style={{ height: 245 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (!scanning.current) return;
              close();
              const result = match(data, requests, Date.now());
              if (result.ok) confirm(result.value);
              else
                Alert.alert(
                  'QR desconhecido ou expirado',
                  'Atualiza os pedidos e volta a tentar.',
                );
            }}
          />
          <Button label="Cancelar" onPress={close} />
        </View>
      )}
      {selected && requests.some((r) => r.ticket === selected.ticket) && (
        <UI.Card>
          <Text style={s.heading}>Confirmar {short(selected)}?</Text>
          <Text style={s.body}>
            Aprova apenas se iniciaste este pedido e o código coincidir nos dois
            ecrãs.
          </Text>
          <Button
            disabled={busy}
            label="Aprovar com biometria"
            onPress={() => {
              confirm(null);
              if (activeTicket(selected, Date.now()))
                answer('approve', selected);
              else Alert.alert('O pedido expirou');
            }}
          />
          <Button secondary label="Cancelar" onPress={() => confirm(null)} />
        </UI.Card>
      )}
      {requests
        .filter((r) => r.ticket !== selected?.ticket)
        .map((r) => (
          <UI.Card key={r.ticket}>
            <Text style={s.heading}>Pedido · {short(r)}</Text>
            <Button
              disabled={busy}
              label="Comparar e aprovar"
              onPress={() => confirm(r)}
            />
            <Button
              disabled={busy}
              secondary
              label="Recusar"
              onPress={() => answer('deny', r)}
            />
          </UI.Card>
        ))}
    </>
  );
}
