import { MovementIcon } from '../Overview';
import { useEffect, useRef, useState } from 'react';
import { Text, View, Pressable, Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { secureStorage } from '@fafrancisco/auth-expo';
import { Button, Field, UI } from '../controls';
import { s, theme as c } from '../inventory/theme';
import type { Bank, Summary, Entry } from './ais';
import { pending, pick, forgetFile } from './picker';
import {
  identifiers,
  lineTitle,
  match,
  merge,
  statement,
  type Notes,
} from './enrich';
import { categories } from './book';

const storage = secureStorage(SecureStore);
const diagnostics = {
  empty: 'O banco não devolveu saldos.',
  invalid: 'Não foi possível converter o valor ou a moeda com segurança.',
  multiple: 'Há vários saldos diferentes do mesmo tipo.',
  unsupported: 'O banco enviou apenas outros tipos de saldo.',
  ok: 'Saldo recebido.',
};
const names: Record<string, string> = {
  INFO: 'Saldo informativo',
  OTHR: 'Outro saldo comunicado',
  XPCD: 'Saldo previsto',
  VALU: 'Saldo por data-valor',
};
const fmt = (v: { minor: number; currency: string }) =>
  new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: v.currency,
  }).format(v.minor / 100);
const stamp = (r: Entry) =>
  r.date.split('-').reverse().join('/') +
  (r.dateKind === 'value' ? ' (data-valor)' : r.dateKind ? ' (operação)' : '') +
  ' · ' +
  fmt(r);
export function BalanceInfo({ a }: { a: Summary }) {
  const alt = a.otherBalance;
  return (
    <View style={{ gap: 4 }}>
      {alt && (
        <Text style={s.label}>
          {names[alt.type] ?? 'Saldo indicativo'} · {fmt(alt)} · fora do total
        </Text>
      )}
      {!a.balance && !alt && (
        <Text style={s.small}>
          {a.diagnostic
            ? diagnostics[a.diagnostic]
            : 'Atualiza para obter o diagnóstico do saldo.'}
        </Text>
      )}
    </View>
  );
}
type Review = ReturnType<typeof match> & { skipped: number };
export function BankRows({
  a,
  uid,
  bank,
  device,
  preview,
  changed,
}: {
  changed: () => void;
  a: Summary;
  uid: string;
  bank: Bank;
  device: string;
  preview: boolean;
}) {
  const key =
    !preview &&
    a.scope &&
    /^[a-f0-9]{32}$/.test(a.scope) &&
    /^[a-f0-9]{64}$/.test(device)
      ? 'house.lab.notes.v1.' + uid + '.' + device + '.' + a.scope
      : '';
  const [query, filter] = useState('');
  const ids = identifiers(a);
  const [notes, set] = useState<Notes>({}),
    [ready, enable] = useState(false),
    [busy, wait] = useState(false),
    [message, say] = useState('');
  const [edit, choose] = useState(-1),
    [text, write] = useState(''),
    [category, select] = useState('');
  const [review, show] = useState<Review | null>(null),
    [omit, exclude] = useState<string[]>([]),
    [paste, type] = useState(''),
    [tools, expand] = useState(false);
  const live = useRef(false),
    working = useRef(false);
  const file =
    pending &&
    pending.uid === uid &&
    pending.scope === key &&
    key &&
    pending.expires > Date.now()
      ? pending
      : undefined;
  useEffect(() => {
    live.current = true;
    if (key)
      void storage
        .read(key)
        .then((raw) => {
          if (!live.current) return;
          const data: Notes = raw ? JSON.parse(raw) : {};
          if (
            !data ||
            typeof data !== 'object' ||
            Array.isArray(data) ||
            Object.values(data).some(
              (n) =>
                !n ||
                typeof n.text !== 'string' ||
                typeof n.category !== 'string',
            )
          )
            throw Error();
          set(data);
          enable(true);
        })
        .catch(() => {
          if (live.current) say('Não foi possível abrir as notas locais.');
        });
    return () => {
      live.current = false;
    };
  }, [key]);
  async function run(fn: () => Promise<void>, failure: string) {
    if (!live.current || !key || !ready || working.current) return;
    working.current = true;
    wait(true);
    say('');
    try {
      await fn();
    } catch {
      if (live.current) say(failure);
    } finally {
      working.current = false;
      if (live.current) wait(false);
    }
  }
  function save(next: Notes, msg: string) {
    void run(async () => {
      if (Object.keys(next).length)
        await storage.write(key, JSON.stringify(next));
      else await storage.remove(key);
      if (live.current) {
        set(next);
        changed();
        choose(-1);
        show(null);
        say(msg);
        type('');
        expand(false);
      }
    }, 'Não foi possível guardar. As alterações não foram confirmadas.');
  }
  function prepare(fromFile: boolean) {
    void run(async () => {
      let data: string | Uint8Array = paste;
      if (fromFile) {
        if (!file || file !== pending || file.expires <= Date.now())
          throw Error();
        forgetFile();
        if (file.file.size > 2000000) throw Error();
        data = await file.file.bytes();
      }
      if (!live.current) return;
      const parsed = statement(data);
      const proposed = match(a, parsed.rows, notes);
      show({ ...proposed, skipped: parsed.skipped });
      exclude([]);
      choose(-1);
      type('');
      expand(false);
    }, 'Não consegui ler este extrato. Usa um PDF de texto, XLSX ou CSV em euros até 2 MB e 300 movimentos. Podes colar as linhas em CSV.');
  }
  function matches(r: Entry, n?: { text?: string; category?: string }) {
    return [n?.text, n?.category, lineTitle(r), stamp(r)]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  }
  const selected =
    review?.changes.filter((row) => !omit.includes(row.id)) ?? [];
  return (
    <View style={{ gap: 10 }}>
      {!preview && !key && (
        <Text style={s.small}>
          Atualiza o saldo e os movimentos para ativar as notas locais.
        </Text>
      )}
      {!!key && !!a.rows.length && (
        <>
          <Text style={s.small}>
            Toca num movimento para editar. As notas ficam protegidas só neste
            dispositivo e nesta ligação.
          </Text>
          {bank === 'Trade Republic' && !review && edit < 0 && (
            <>
              {file ? (
                <>
                  <Button
                    disabled={!ready || busy}
                    label="Rever extrato selecionado"
                    onPress={() => prepare(true)}
                  />
                  <Button
                    secondary
                    label="Descartar ficheiro"
                    onPress={() => {
                      forgetFile();
                      say('Ficheiro descartado.');
                    }}
                  />
                </>
              ) : (
                <Button
                  secondary
                  label={
                    tools ? 'Fechar importação' : 'Complementar com extrato'
                  }
                  disabled={!ready || busy}
                  onPress={() => {
                    expand(!tools);
                    say('');
                  }}
                />
              )}
              {tools && !file && (
                <UI.Card>
                  <Text style={s.label}>Extrato de conta · Trade Republic</Text>
                  <Text style={s.small}>
                    Escolhe o extrato desta conta em euros. O ficheiro fica no
                    telemóvel. Só são propostas descrições para movimentos
                    existentes e sem descrição. Após desbloquear, volta aqui em
                    dois minutos para rever.
                  </Text>
                  <Button
                    label="Escolher PDF, CSV ou XLSX"
                    disabled={busy}
                    onPress={() =>
                      void run(async () => {
                        await pick(uid, -1, key);
                        if (live.current && pending)
                          say('Extrato selecionado.');
                      }, 'Não foi possível abrir o seletor.')
                    }
                  />
                  <Field
                    label="Ou cola CSV · Data;Descrição;Valor"
                    value={paste}
                    onChangeText={type}
                    multiline
                    maxLength={100000}
                    autoCorrect={false}
                    autoComplete="off"
                    placeholder="31/12/2026;Café;-1,20"
                  />
                  <Button
                    secondary
                    label="Rever CSV"
                    disabled={!paste.trim() || busy}
                    onPress={() => prepare(false)}
                  />
                </UI.Card>
              )}
            </>
          )}
          {!!Object.keys(notes).length && !review && edit < 0 && (
            <Button
              secondary
              disabled={busy}
              label="Limpar notas desta conta"
              onPress={() =>
                Alert.alert(
                  'Apagar descrições e categorias locais?',
                  'Inclui as notas de movimentos anteriores desta ligação.',
                  [
                    { text: 'Cancelar' },
                    {
                      text: 'Apagar',
                      style: 'destructive',
                      onPress: () => save({}, 'Notas apagadas.'),
                    },
                  ],
                )
              }
            />
          )}
        </>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={s.small}>
          {message}
        </Text>
      )}
      {review && (
        <UI.Card>
          <Text style={s.label}>
            Rever · {selected.length} descrições selecionadas
          </Text>
          <Text style={s.small}>
            {review.existing} já preenchidas · {review.ambiguous} sem
            correspondência segura · {review.outside} fora da lista ·{' '}
            {review.skipped} linhas não lidas
          </Text>
          <Text style={s.small}>
            Confirma a conta, a data e o valor. Toca para excluir. Não serão
            criados movimentos.
          </Text>
          {review.changes.map((v) => (
            <Pressable
              key={v.id}
              disabled={busy}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !omit.includes(v.id) }}
              style={{ minHeight: 52, paddingVertical: 6 }}
              onPress={() =>
                exclude((old) =>
                  old.includes(v.id)
                    ? old.filter((k) => k !== v.id)
                    : [...old, v.id],
                )
              }
            >
              <Text style={s.label}>
                {omit.includes(v.id) ? '○ ' : '✓ '}
                {v.text}
              </Text>
              <Text style={s.small}>{stamp(a.rows[v.index])}</Text>
            </Pressable>
          ))}
          {!!selected.length && (
            <Button
              label={'Aplicar descrições · ' + selected.length}
              disabled={busy}
              onPress={() =>
                save(
                  merge(notes, selected),
                  selected.length +
                    ' descrições aplicadas. Nenhum movimento criado.',
                )
              }
            />
          )}
          <Button
            secondary
            label="Fechar sem guardar"
            disabled={busy}
            onPress={() => show(null)}
          />
        </UI.Card>
      )}
      {!review && a.rows.length > 0 && (
        <Field
          label="Pesquisar movimentos"
          placeholder="Descrição, categoria, data ou valor"
          value={query}
          onChangeText={filter}
        />
      )}
      {!review &&
        query.trim() &&
        !a.rows.some((r, j) => matches(r, notes[ids[j]])) && (
          <Text style={s.small}>Sem resultados.</Text>
        )}
      {!review &&
        a.rows.map((r, j) => {
          const id = ids[j],
            n = id ? notes[id] : undefined;
          if (!matches(r, n)) return null;
          const title = n?.text || lineTitle(r);
          const editable = ready && !!id && !busy;
          return (
            <View
              key={j}
              style={{
                gap: 6,
                borderBottomWidth: 1,
                borderColor: c.border,
                paddingVertical: 8,
              }}
            >
              <Pressable
                disabled={!editable}
                accessibilityRole={editable ? 'button' : 'text'}
                onPress={() => {
                  choose(j);
                  write(n?.text || '');
                  select(n?.category || '');
                  say('');
                  expand(false);
                }}
                style={{ minHeight: 48, gap: 3 }}
              >
                <View style={[s.row, { gap: 8 }]}>
                  <MovementIcon category={n?.category} income={r.minor > 0} />
                  <View style={s.grow}>
                    <Text style={s.label}>{title}</Text>
                    <Text style={s.small}>{stamp(r).split(' · ')[0]}</Text>
                  </View>
                  <Text
                    style={[
                      s.label,
                      {
                        maxWidth: '44%',
                        color: r.minor < 0 ? c.ink : c.primary,
                      },
                    ]}
                  >
                    {r.minor > 0 ? '+' : ''}
                    {fmt(r)}
                  </Text>
                </View>
                {n && (
                  <Text style={s.small}>
                    {[
                      n.category,
                      n.source === 'statement' ? 'Extrato' : 'Nota pessoal',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                )}
                {!id && !!key && (
                  <Text style={s.small}>
                    Sem identificação única para guardar uma nota.
                  </Text>
                )}
              </Pressable>
              {edit === j && (
                <UI.Card>
                  <Field
                    label="Descrição pessoal"
                    value={text}
                    placeholder={lineTitle(r)}
                    onChangeText={write}
                    maxLength={160}
                    autoCorrect={false}
                    autoComplete="off"
                  />
                  <Text style={s.label}>Categoria</Text>
                  <View
                    style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
                  >
                    {categories.map((cat) => (
                      <Pressable
                        key={cat}
                        accessibilityRole="button"
                        accessibilityState={{ selected: cat === category }}
                        style={{
                          padding: 12,
                          minHeight: 46,
                          backgroundColor:
                            cat === category ? c.highlight : c.soft,
                          borderRadius: 12,
                        }}
                        onPress={() => select(cat === category ? '' : cat)}
                      >
                        <Text style={s.small}>
                          {cat === category ? '✓ ' : ''}
                          {cat}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Button
                    label="Guardar nota"
                    disabled={busy || (!text.trim() && !category)}
                    onPress={() =>
                      save(
                        {
                          ...notes,
                          [id]: {
                            text: text.trim(),
                            category,
                            source: 'manual',
                          },
                        },
                        'Nota guardada.',
                      )
                    }
                  />
                  {n && (
                    <Button
                      secondary
                      label="Retirar nota"
                      disabled={busy}
                      onPress={() => {
                        const next = { ...notes };
                        delete next[id];
                        save(next, 'Nota retirada.');
                      }}
                    />
                  )}
                  <Button
                    secondary
                    label="Cancelar"
                    disabled={busy}
                    onPress={() => choose(-1)}
                  />
                </UI.Card>
              )}
            </View>
          );
        })}
    </View>
  );
}
