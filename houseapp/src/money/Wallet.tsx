import { Overview, MovementIcon, Recent } from '../Overview';
import { themed } from '../appearance';
import { useNavigationMemory } from '../access';
import { Banks } from './Banks';
import { UI } from '../controls';
import { useEffect, useRef, useState, useMemo } from 'react';
import {
  StyleSheet,
  ScrollView,
  Text,
  TextInput,
  View,
  Pressable,
} from 'react-native';
import { pick, pending, forgetFile } from './picker';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { Button } from '../inventory/ui';
import { s, theme as c } from '../inventory/theme';
import { openLedger } from '../google';
import { profile } from '../profile';
import {
  banks,
  categories,
  cents,
  example,
  iso,
  ledger,
  parse,
  review,
  today,
  totals,
  type Batch,
  type Event,
  type Op,
} from './book';
import { readTable } from './files';
const fmt = new Intl.NumberFormat('pt-PT', {
  style: 'currency',
  currency: 'EUR',
});
const euro = (n: number) => fmt.format(n / 100);
const stamp = (at: string) =>
  new Date(at).toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
const t = themed(() =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    card: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      padding: 16,
      gap: 10,
    },
    pill: {
      minHeight: 44,
      borderRadius: 14,
      justifyContent: 'center',
      paddingHorizontal: 12,
      backgroundColor: c.surface,
    },
    small: { fontSize: 13, color: c.muted, lineHeight: 19 },
    bold: { fontSize: 16, fontWeight: '700', color: c.ink },
    white: { color: 'white', fontWeight: '700', fontSize: 18 },
    line: {
      borderBottomWidth: 1,
      borderColor: c.border,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
  }),
);
function Chip({
  label,
  on,
  action,
}: {
  label: string;
  on?: boolean;
  action: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={action}
      style={[t.pill, on && { backgroundColor: c.primary }]}
    >
      <Text style={[s.label, { color: on ? c.surface : c.primary }]}>
        {label}
      </Text>
    </Pressable>
  );
}
function Field({
  label,
  value,
  set,
  amount = false,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  amount?: boolean;
}) {
  return (
    <UI.Field
      label={label}
      autoCorrect={false}
      autoComplete="off"
      keyboardType={amount ? 'decimal-pad' : 'default'}
      value={value}
      onChangeText={set}
      maxLength={160}
    />
  );
}
const pages = [
  'Resumo',
  'Bancos',
  'Movimentos',
  'Contas',
  'Extratos',
  'Histórico',
];
export function Wallet({ lock }: { lock: () => void }) {
  const uid = profile(),
    demo = uid === 'demo';
  const [events, setEvents] = useState<Event[]>(() => (demo ? example() : []));
  const [ready, setReady] = useState(demo),
    [busy, setBusy] = useState(false),
    [notice, msg] = useState(''),
    [last, setLast] = useState(''),
    [failed, fail] = useState(false);
  const memory = useNavigationMemory();
  const [page, setPage] = useState<string>(memory.finance),
    [month, setMonth] = useState(today().slice(0, 7)),
    [account, choose] = useState(0),
    [filter, setFilter] = useState(0),
    [query, search] = useState(''),
    [limit, more] = useState(40);
  const [name, setName] = useState(''),
    [value, setValue] = useState(''),
    [date, setDate] = useState(today),
    [category, cat] = useState(categories[0]),
    [kind, type] = useState('Despesa'),
    [to, destination] = useState(0);
  const [paste, setPaste] = useState(''),
    [draft, preview] = useState<Batch | null>(null),
    [skip, exclude] = useState<number[]>([]),
    [errors, rejected] = useState<number[]>([]),
    [undo, confirm] = useState(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const { accounts, lines, voided } = useMemo(() => ledger(events), [events]);
  const ids = [...accounts.keys()],
    id = account || ids[0];
  const inMonth = lines.filter((x) => x.date.startsWith(month));
  const { income, expenses, groups } = totals(inMonth);
  const matches = inMonth.filter(
    (l) =>
      (!filter || l.account === filter) &&
      [l.label, l.category, l.ref]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const candidates = useMemo(
    () =>
      draft
        ? review(
            draft.rows,
            lines.filter((l) => l.account === draft.account),
          )
        : [],
    [draft, lines],
  );
  const run = useRef<(op?: Op) => void>(() => {});
  function top() {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function go(p: string) {
    memory.wallet(p);
    setPage(p);
    msg('');
    setName('');
    setValue('');
    type('Despesa');
    setDate(today());
    destination(0);
    cat(categories[0]);
    preview(null);
    setPaste('');
    confirm(0);
    more(40);
    search('');
    setFilter(0);
    top();
  }
  function imported(input: string | Uint8Array, acct: number) {
    try {
      const { source, table } = readTable(input);
      const result = parse(table, source);
      const flags = review(
        result.rows,
        lines.filter((l) => l.account === acct),
      );
      go('Extratos');
      choose(acct);
      preview({
        kind: 'batch',
        account: acct,
        rows: result.rows,
        source,
        skipped: 0,
      });
      exclude(flags.flatMap((f, i) => (f ? [i] : [])));
      rejected(result.errors);
    } catch {
      msg(
        'Não consegui ler este extrato. Usa até 300 movimentos em EUR e 2 MB. Para PDF complexo ou digitalizado, exporta em CSV.',
      );
      top();
    }
  }
  useEffect(() => {
    let alive = true,
      working = false;
    let port: ReturnType<typeof openLedger> | undefined;
    let local = 0,
      uncertain = false;
    async function sync(op?: Op) {
      if (working || !alive || (uncertain && op)) return;
      working = true;
      setBusy(true);
      try {
        if (!demo) port ??= openLedger(uid);
        const reply = demo
          ? {
              events: op
                ? [{ op, at: new Date().toISOString(), id: 8 + local++ }]
                : [],
              saved: !!op,
            }
          : await port!.run(op ?? null);
        if (!alive) return;
        if (reply.events.length) setEvents((prev) => prev.concat(reply.events));
        setReady(true);
        fail(false);
        setLast(stamp(new Date().toISOString()));
        const recovered = 'recovered' in reply ? reply.recovered : undefined;
        if (
          recovered ||
          op ||
          uncertain ||
          (!demo && reply.events.length && local > 0)
        ) {
          go('Histórico');
          msg(
            recovered
              ? recovered === 'applied'
                ? 'O pedido anterior foi guardado. Confirma o histórico.'
                : 'O pedido anterior ficou sem efeito. Revê os dados antes de voltar a guardar.'
              : uncertain
                ? 'Confirma o histórico antes de repetir a operação.'
                : op && reply.saved
                  ? 'Guardado.'
                  : op
                    ? 'Outro dispositivo alterou os dados. Revê o histórico e volta a tentar.'
                    : 'Chegaram alterações de outro dispositivo. Confirma o histórico.',
          );
          uncertain = false;
        }
        if (!demo) local++;
      } catch (err) {
        if (!alive) return;
        if (err instanceof Error && err.message === 'access') {
          setEvents([]);
          go('Resumo');
          forgetFile();
          setReady(false);
          port?.dispose();
          port = undefined;
          msg(
            'Acesso indisponível. Confirma a tua sessão Google e a permissão financeira.',
          );
        } else {
          uncertain = !!op || uncertain;
          msg(
            uncertain
              ? 'Gravação por confirmar. Sincroniza antes de repetir.'
              : 'Falha de sincronização. Verifica a ligação.',
          );
        }
        fail(true);
        top();
      } finally {
        working = false;
        if (alive) setBusy(false);
      }
    }
    run.current = sync;
    if (!demo) void sync();
    const timer = setInterval(() => {
      if (!demo) void sync();
    }, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
      port?.dispose();
    };
  }, [uid, demo]);
  const file =
    !pending?.scope && pending?.uid === uid && pending.expires > Date.now()
      ? pending
      : undefined;
  function submit() {
    try {
      if (page === 'Nova conta') {
        if (
          !name.trim() ||
          name.trim().length > 60 ||
          ids.some(
            (i) =>
              accounts.get(i)?.name.toLowerCase() === name.trim().toLowerCase(),
          )
        )
          throw Error();
        run.current({
          kind: 'account',
          name: name.trim(),
          opening: cents(value || '0'),
        });
        return;
      }
      const amount = cents(value);
      if (
        amount <= 0 ||
        !id ||
        !name.trim() ||
        (kind === 'Transferência' && (!to || to === id))
      )
        throw Error();
      const dt = iso(date);
      setMonth(dt.slice(0, 7));
      run.current({
        kind: 'batch',
        source: 'Manual',
        account: id,
        skipped: 0,
        ...(kind === 'Transferência' ? { to } : {}),
        rows: [
          {
            label: name.trim(),
            cents: kind === 'Receita' ? amount : -amount,
            ref: '',
            date: dt,
            category: kind === 'Transferência' ? kind : category,
          },
        ],
      });
    } catch {
      msg(
        page === 'Nova conta'
          ? 'Indica um nome único até 60 caracteres e um saldo válido.'
          : 'Confirma descrição, data, valor positivo e contas. Usa duas casas decimais no máximo.',
      );
      top();
    }
  }
  function shift(delta: number) {
    const d = new Date(month + '-01T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth() + delta);
    setMonth(d.toISOString().slice(0, 7));
  }
  const selector = (
    <View style={t.wrap}>
      {ids.map((i) => (
        <Chip
          key={i}
          label={accounts.get(i)!.name}
          on={i === id}
          action={() => choose(i)}
        />
      ))}
    </View>
  );
  const disabled = busy || failed;
  const add = (
    <Button label="Adicionar conta" onPress={() => go('Nova conta')} />
  );
  const period = (
    <View style={t.row}>
      <Chip label="‹" action={() => shift(-1)} />
      <Text
        style={[
          t.bold,
          { flex: 1, textAlign: 'center', textTransform: 'capitalize' },
        ]}
      >
        {new Date(month + '-15').toLocaleDateString('pt-PT', {
          month: 'long',
          year: 'numeric',
        })}
      </Text>
      <Chip label="›" action={() => shift(1)} />
    </View>
  );
  return (
    <ScrollView
      ref={scroll}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 14, paddingBottom: 80 }}
    >
      <View style={t.row}>
        <Text style={[s.title, { flex: 1 }]}>Finanças</Text>
        {!demo && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bloquear a app"
            style={t.pill}
            onPress={lock}
          >
            <Icon name="lock-outline" size={23} color={c.primary} />
          </Pressable>
        )}
      </View>
      <Text style={t.small}>
        {demo
          ? 'Demonstração · A cópia desaparece ao mudar de separador.'
          : 'Bancos pessoais · Nas contas partilhadas usa apenas dados fictícios.'}
      </Text>
      {!demo && (
        <View style={t.row}>
          <Text style={[t.small, { flex: 1 }]}>
            {busy
              ? 'A sincronizar…'
              : failed
                ? 'Sem confirmação'
                : last
                  ? 'Atualizado ' + last
                  : 'A ligar ao LAB…'}
          </Text>
          <Chip label="Sincronizar" action={() => run.current()} />
        </View>
      )}
      {!!notice && (
        <Text
          accessibilityLiveRegion="polite"
          style={[t.card, { padding: 12, color: failed ? c.error : c.ink }]}
        >
          {notice}
        </Text>
      )}
      {ready && (
        <>
          {file && accounts.has(file.account) && (
            <View style={t.card}>
              <Text style={s.label}>
                Extrato pendente · {accounts.get(file.account)?.name}
              </Text>
              <Button
                label="Rever ficheiro selecionado"
                onPress={async () => {
                  try {
                    if (
                      file !== pending ||
                      file.expires <= Date.now() ||
                      file.file.size > 2000000
                    )
                      throw Error();
                    forgetFile();
                    imported(await file.file.bytes(), file.account);
                  } catch {
                    msg('Ficheiro indisponível ou maior que 2 MB.');
                  }
                }}
              />
              <Chip
                label="Descartar"
                action={() => {
                  forgetFile();
                  go('Resumo');
                }}
              />
            </View>
          )}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {pages.map((p) => (
              <Chip key={p} label={p} on={page === p} action={() => go(p)} />
            ))}
          </ScrollView>
          {page === 'Bancos' && <Banks uid={uid} />}
          {page === 'Resumo' && (
            <>
              <Overview accounts={accounts} lines={lines} go={go} />
              {!id ? (
                <>
                  <Text style={s.body}>
                    Começa por adicionar uma conta de teste. Usa o saldo
                    anterior ao primeiro movimento.
                  </Text>
                  {add}
                </>
              ) : (
                <>
                  <UI.Card style={{ gap: 14 }}>
                    {period}
                    <View style={t.row}>
                      {[
                        ['Entradas', income],
                        ['Saídas', expenses],
                      ].map(([label, n], i) => (
                        <View
                          key={label}
                          style={[
                            t.card,
                            {
                              flex: 1,
                              backgroundColor: i ? c.warning : c.highlight,
                            },
                          ]}
                        >
                          <Text style={s.label}>{label}</Text>
                          <Text style={t.bold}>{euro(Number(n))}</Text>
                        </View>
                      ))}
                    </View>
                    <Text style={t.bold}>
                      Resultado do mês · {euro(income - expenses)}
                    </Text>
                    <Button
                      label="Novo movimento"
                      icon="plus"
                      onPress={() => go('Novo')}
                    />
                  </UI.Card>
                  <Recent
                    lines={inMonth}
                    accounts={accounts}
                    on={() => go('Movimentos')}
                  />
                  <UI.Card style={{ gap: 14 }}>
                    {groups.length > 0 && (
                      <Text style={s.heading}>Despesas por categoria</Text>
                    )}
                    {groups.map(([label, n]) => (
                      <Pressable
                        key={label}
                        onPress={() => {
                          go('Movimentos');
                          search(label);
                        }}
                        style={{ gap: 7 }}
                      >
                        <View style={t.row}>
                          <MovementIcon category={label} income={false} />
                          <Text style={[s.label, { flex: 1 }]}>{label}</Text>
                          <Text style={s.label}>{euro(n)}</Text>
                        </View>
                        <UI.ProgressBar
                          value={(100 * n) / expenses}
                          label={label}
                        />
                      </Pressable>
                    ))}
                    <Text style={t.small}>
                      As transferências manuais entre contas ficam fora do
                      resultado mensal.
                    </Text>
                  </UI.Card>
                </>
              )}
            </>
          )}
          {page === 'Contas' && (
            <>
              {ids.map((i) => {
                const a = accounts.get(i)!,
                  recent = [...events]
                    .reverse()
                    .find(
                      (e) =>
                        e.op.kind === 'batch' &&
                        e.op.account === i &&
                        e.op.source !== 'Manual' &&
                        !voided.has(e.id),
                    );
                return (
                  <View key={i} style={t.card}>
                    <Text style={t.bold}>{a.name}</Text>
                    <Text style={s.heading}>{euro(a.balance)}</Text>
                    <Text style={t.small}>
                      Manual · Sem consentimento bancário ativo
                      {recent
                        ? '\nÚltima importação · ' + stamp(recent.at)
                        : ' · Sem extratos'}
                    </Text>
                    <View style={t.wrap}>
                      <Chip
                        label="Movimentos"
                        action={() => {
                          go('Movimentos');
                          setFilter(i);
                          choose(i);
                        }}
                      />
                      <Chip
                        label="Importar"
                        action={() => {
                          go('Extratos');
                          choose(i);
                        }}
                      />
                    </View>
                  </View>
                );
              })}
              {add}
            </>
          )}
          {page === 'Nova conta' && (
            <>
              <Text style={s.heading}>Nova conta em euros</Text>
              <View style={t.wrap}>
                {banks.map((b) => (
                  <Chip
                    key={b}
                    label={b}
                    on={b === name}
                    action={() => setName(b)}
                  />
                ))}
              </View>
              <Field label="Nome da conta" value={name} set={setName} />
              <Field
                label="Saldo inicial (€) antes dos movimentos"
                value={value}
                set={setValue}
              />
              <Button
                label="Guardar conta"
                disabled={disabled}
                onPress={submit}
              />
            </>
          )}
          {page === 'Movimentos' && (
            <>
              {period}
              {!id ? (
                add
              ) : (
                <>
                  <Button label="Novo movimento" onPress={() => go('Novo')} />
                  <View style={t.wrap}>
                    {[0, ...ids].map((i) => (
                      <Chip
                        key={i}
                        label={accounts.get(i)?.name ?? 'Todas'}
                        on={filter === i}
                        action={() => setFilter(i)}
                      />
                    ))}
                  </View>
                  <Field
                    label="Procurar descrição, categoria ou referência"
                    value={query}
                    set={search}
                  />
                  {!matches.length && (
                    <Text style={s.body}>
                      Sem movimentos para esta seleção.
                    </Text>
                  )}
                  {matches.slice(0, limit).map((l, i) => (
                    <View key={i} style={{ gap: 8 }}>
                      {matches[i - 1]?.date !== l.date && (
                        <Text style={s.small}>
                          {l.date.split('-').reverse().join('/')}
                        </Text>
                      )}
                      <View style={[t.card, t.row, { padding: 12 }]}>
                        <MovementIcon
                          category={l.category}
                          income={l.cents > 0}
                        />
                        <View style={s.grow}>
                          <Text style={t.bold}>{l.label}</Text>
                          <Text style={t.small}>
                            {accounts.get(l.account)?.name} · {l.category} · #
                            {l.batch} {l.ref}
                          </Text>
                        </View>
                        <Text
                          style={[
                            t.bold,
                            { color: l.cents < 0 ? c.amber : c.primary },
                          ]}
                        >
                          {l.cents > 0 ? '+' : ''}
                          {euro(l.cents)}
                        </Text>
                      </View>
                    </View>
                  ))}
                  {matches.length > limit && (
                    <Chip label="Ver mais" action={() => more(limit + 40)} />
                  )}
                </>
              )}
            </>
          )}
          {page === 'Novo' && (
            <>
              <View style={t.wrap}>
                {[
                  'Despesa',
                  'Receita',
                  ...(ids.length > 1 ? ['Transferência'] : []),
                ].map((k) => (
                  <Chip
                    label={k}
                    key={k}
                    on={kind === k}
                    action={() => type(k)}
                  />
                ))}
              </View>
              <Text style={s.label}>Conta</Text>
              {selector}
              {kind === 'Transferência' ? (
                <>
                  <Text style={s.label}>Destino</Text>
                  <View style={t.wrap}>
                    {ids
                      .filter((i) => i !== id)
                      .map((i) => (
                        <Chip
                          label={accounts.get(i)!.name}
                          key={i}
                          on={to === i}
                          action={() => destination(i)}
                        />
                      ))}
                  </View>
                </>
              ) : (
                <View style={t.wrap}>
                  {categories.map((k) => (
                    <Chip
                      key={k}
                      label={k}
                      on={category === k}
                      action={() => cat(k)}
                    />
                  ))}
                </View>
              )}
              <Field label="Descrição" value={name} set={setName} />
              <Field label="Montante (€)" value={value} set={setValue} amount />
              <Field label="Data" value={date} set={setDate} />
              <Button
                disabled={disabled}
                label="Guardar movimento"
                onPress={submit}
              />
            </>
          )}
          {page === 'Extratos' &&
            (!id ? (
              add
            ) : draft ? (
              <>
                <Text style={s.heading}>
                  {draft.source} · {accounts.get(draft.account)?.name}
                </Text>
                <Text style={s.body}>
                  {draft.rows.length - skip.length} selecionados · {skip.length}{' '}
                  excluídos · {errors.length} linhas não lidas
                </Text>
                {!!errors.length && (
                  <Text style={{ color: c.error }}>
                    Verifica as linhas {errors.slice(0, 20).join(', ')}
                    {errors.length > 20 ? '…' : ''}. Só serão gravados os
                    movimentos selecionados.
                  </Text>
                )}
                <Text style={t.small}>
                  Confirma os valores e sinais. Toca para incluir ou excluir.
                  Referências repetidas ou em conflito ficam bloqueadas.
                </Text>
                {draft.rows.map((r, i) => (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: !skip.includes(i) }}
                    key={i}
                    style={t.line}
                    disabled={
                      !!candidates[i] && candidates[i] !== 'Possível repetição'
                    }
                    onPress={() =>
                      exclude(
                        skip.includes(i)
                          ? skip.filter((j) => j !== i)
                          : skip.concat(i),
                      )
                    }
                  >
                    <Icon
                      name={
                        skip.includes(i)
                          ? 'checkbox-blank-outline'
                          : 'checkbox-marked'
                      }
                      size={22}
                      color={c.primary}
                    />
                    <View style={s.grow}>
                      <Text style={s.label}>{r.label}</Text>
                      <Text style={t.small}>
                        {r.date} {r.ref}
                      </Text>
                      {!!candidates[i] && (
                        <Text style={{ color: c.amber }}>{candidates[i]}</Text>
                      )}
                    </View>
                    <Text style={s.label}>{euro(r.cents)}</Text>
                  </Pressable>
                ))}
                <Button
                  disabled={disabled || draft.rows.length === skip.length}
                  label={
                    'Confirmar ' +
                    (draft.rows.length - skip.length) +
                    ' movimentos'
                  }
                  onPress={() => {
                    const rows = draft.rows.filter((_, i) => !skip.includes(i));
                    setMonth(rows[0].date.slice(0, 7));
                    run.current({
                      ...draft,
                      rows,
                      skipped: skip.length + errors.length,
                    });
                  }}
                />
                <Button
                  secondary
                  label="Cancelar"
                  onPress={() => go('Extratos')}
                />
              </>
            ) : (
              <>
                {selector}
                <Text style={s.body}>
                  CSV, Excel (.xlsx, primeira folha) ou PDF de texto simples com
                  data, descrição e valor com sinal. Até 2 MB e 300 movimentos
                  em euros.
                </Text>
                <Text style={t.small}>
                  O ficheiro fica no dispositivo. Após escolher, volta a
                  desbloquear a app, abre Finanças e toca em Rever dentro de
                  dois minutos. Apenas as linhas confirmadas são partilhadas no
                  LAB.
                </Text>
                <Button
                  label="Escolher ficheiro"
                  onPress={async () => {
                    try {
                      await pick(uid, id);
                      if (pending) msg('Ficheiro selecionado.');
                    } catch {
                      msg(
                        'Não foi possível abrir o seletor. Cola o CSV abaixo.',
                      );
                    }
                    top();
                  }}
                />
                <Text style={s.label}>Ou cola os movimentos em CSV</Text>
                <TextInput
                  autoCorrect={false}
                  autoComplete="off"
                  multiline
                  style={[
                    s.input,
                    { minHeight: 110, textAlignVertical: 'top' },
                  ]}
                  value={paste}
                  onChangeText={setPaste}
                  maxLength={100000}
                  placeholder={
                    'Data;Descrição;Valor;Referência\n02/01/2027;Loja;-12,34;A01'
                  }
                  placeholderTextColor={c.muted}
                />
                <Button
                  secondary
                  label="Usar exemplo fictício"
                  onPress={() =>
                    setPaste(
                      'Data;Descrição;Valor;Referência\n' +
                        today() +
                        ';Mercearia;-34,15;LAB001\n' +
                        today() +
                        ';Reembolso;5,45;LAB002',
                    )
                  }
                />
                <Button
                  disabled={!paste.trim()}
                  label="Rever CSV"
                  onPress={() => imported(paste, id)}
                />
              </>
            ))}
          {page === 'Histórico' && (
            <>
              {!events.length && (
                <Text style={s.body}>Ainda não há registos.</Text>
              )}
              {[...events]
                .reverse()
                .slice(0, limit)
                .map(({ id: i, op, at }) => (
                  <View key={i} style={t.card}>
                    <Text style={t.small}>
                      #{i} · {stamp(at)}
                    </Text>
                    {op.kind === 'account' ? (
                      <Text style={t.bold}>
                        {op.name} · {euro(op.opening)}
                      </Text>
                    ) : op.kind === 'undo' ? (
                      <Text style={s.label}>
                        Anulação do registo #{op.target}
                      </Text>
                    ) : (
                      <>
                        <Text style={t.bold}>
                          {op.source} · {accounts.get(op.account)?.name}
                        </Text>
                        <Text style={s.label}>
                          {op.rows.length === 1
                            ? op.rows[0].label
                            : op.rows.length + ' movimentos'}{' '}
                          · {euro(op.rows.reduce((sum, r) => sum + r.cents, 0))}
                        </Text>
                        {!!op.skipped && (
                          <Text style={t.small}>
                            {op.skipped} linhas excluídas
                          </Text>
                        )}
                        {voided.has(i) ? (
                          <Text style={t.small}>Anulado</Text>
                        ) : undo === i ? (
                          <>
                            <Text style={s.body}>
                              Anular todos os movimentos deste registo para
                              ambos os perfis? O original permanece no
                              histórico.
                            </Text>
                            <Button
                              label="Confirmar anulação"
                              disabled={disabled}
                              onPress={() =>
                                run.current({ kind: 'undo', target: i })
                              }
                            />
                            <Chip label="Cancelar" action={() => confirm(0)} />
                          </>
                        ) : (
                          <Chip
                            label="Anular registo"
                            action={() => confirm(i)}
                          />
                        )}
                      </>
                    )}
                  </View>
                ))}
              {events.length > limit && (
                <Chip label="Ver mais" action={() => more(limit + 40)} />
              )}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}
