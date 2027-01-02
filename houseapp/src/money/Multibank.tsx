import { combine, classify, type Folders } from './archive';
import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { secureStorage } from '@fafrancisco/auth-expo';
import { UI, Field } from '../controls';
import { Heading, MovementIcon } from '../Overview';
import { s, theme as c } from '../inventory/theme';
import type { Connection } from './ais';
import { identifiers, lineTitle, type Notes } from './enrich';
import {
  aggregate,
  detect,
  dateOf,
  day,
  type History,
  type Movement,
} from './consolidate';
const store = secureStorage(SecureStore);
const money = (minor: number, currency = 'EUR') =>
  new Intl.NumberFormat('pt-PT', { style: 'currency', currency }).format(
    minor / 100,
  );
const short = (iso: string) => iso.slice(5).split('-').reverse().join('/');
function Choices({
  title,
  values,
  value,
  change,
}: {
  title: string;
  values: string[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6 }}
    >
      {values.map((v) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title + ' · ' + v}
          accessibilityState={{ selected: v === value }}
          key={v}
          onPress={() => change(v)}
          style={{
            backgroundColor: v === value ? c.primary : c.soft,
            minHeight: 42,
            paddingHorizontal: 13,
            borderRadius: 14,
            justifyContent: 'center',
          }}
        >
          <Text style={[s.label, { color: v === value ? c.surface : c.ink }]}>
            {v}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
const periods = ['7 dias', '30 dias', '90 dias', '180 dias', '2026'];
export function Multibank({
  folders,
  links,
  history,
  uid,
  device,
  version,
  compact = false,
}: {
  folders: Folders;
  links: Connection[];
  history: History;
  uid: string;
  device: string;
  version: number;
  compact?: boolean;
}) {
  const [notes, annotate] = useState<Record<string, Notes>>({}),
    [query, search] = useState(''),
    [bank, chooseBank] = useState('Todos'),
    [account, chooseAccount] = useState('Todas'),
    [period, choosePeriod] = useState('30 dias'),
    [category, chooseCategory] = useState('Categorias'),
    [limit, more] = useState(12),
    [error, warn] = useState(false);
  const stamps = links.filter((x) => x.accounts.length).map((x) => x.updated);
  const accounts = useMemo(
    () =>
      links.flatMap((x) =>
        x.accounts.map((a, i) => {
          const folder = a.scope ? folders[a.scope] : undefined;
          const past = history[x.bank]?.past.find((p) => p.scope === a.scope);
          const live = past?.rows ?? a.rows;
          const joined =
            folder && folder.bank === x.bank
              ? combine(
                  folder,
                  live,
                  new Date(x.updated - 29 * 86400000)
                    .toISOString()
                    .slice(0, 10),
                )
              : null;
          return {
            bank: x.bank,
            name: x.bank + ' · ' + (i + 1),
            balance: a.balance,
            points: past?.points ?? [],
            a,
            rows: joined?.rows ?? live,
            ambiguous: joined?.ambiguous,
            incomplete: past?.incomplete || a.partial || a.skipped > 0,
          };
        }),
      ),
    [links, history, folders],
  );
  const scopes = JSON.stringify(accounts.map((x) => x.a.scope).filter(Boolean));
  useEffect(() => {
    let active = true;
    warn(false);
    if (uid !== 'demo' && /^[a-f0-9]{64}$/.test(device)) {
      const ids: string[] = JSON.parse(scopes);
      void Promise.all(
        ids
          .filter((v) => /^[a-f0-9]{32}$/.test(v))
          .map(async (id) => {
            const raw = await store.read(
              'house.lab.notes.' + uid + '.' + device + '.' + id,
            );
            const data: Notes = raw ? JSON.parse(raw) : {};
            if (
              !data ||
              Object.values(data).some(
                (n) =>
                  !n ||
                  typeof n.text !== 'string' ||
                  typeof n.category !== 'string',
              )
            )
              throw Error();
            return [id, data] as const;
          }),
      )
        .then((pairs) => {
          if (active) annotate(Object.fromEntries(pairs));
        })
        .catch(() => {
          if (active) warn(true);
        });
    }
    return () => {
      active = false;
    };
  }, [scopes, uid, device, version]);
  const all = useMemo(
    () =>
      detect(
        accounts.flatMap((x) => {
          const ids = identifiers(x.a);
          const current = new Map(
            x.a.rows.map((r, i) => [JSON.stringify(r), ids[i]] as const),
          );
          return x.rows.map((r): Movement => {
            const key = r.token
              ? 'r_' + r.token
              : current.get(JSON.stringify(r));
            const note = key && x.a.scope ? notes[x.a.scope]?.[key] : undefined;
            return {
              ...r,
              bank: x.bank,
              account: x.name,
              title: note?.text || lineTitle(r),
              category: note?.category || classify(r) || 'Sem categoria',
            };
          });
        }),
      ),
    [accounts, notes],
  );
  const selected = accounts.filter(
    (x) =>
      (bank === 'Todos' || x.bank === bank) &&
      (account === 'Todas' || x.name === account),
  );
  const expected =
    account === 'Todas'
      ? links
          .filter((l) => bank === 'Todos' || l.bank === bank)
          .reduce((n, x) => n + x.count, 0)
      : 1;
  const { subtotal, count, complete, series } = aggregate(selected, expected);
  const from =
    period === '2026'
      ? '2026-01-01'
      : dateOf(Date.now() - (parseInt(period, 10) - 1) * day);
  const graph = series.filter(
    (p) => p.date >= from && (period !== '2026' || p.date < '2027-01-01'),
  );
  const lo = Math.min(...graph.map((x) => x.minor)),
    hi = Math.max(...graph.map((x) => x.minor));
  const rows = all.filter(
    (r) =>
      r.date >= from &&
      (period !== '2026' || r.date < '2027-01-01') &&
      (bank === 'Todos' || r.bank === bank) &&
      (account === 'Todas' || r.account === account),
  );
  const filtered = rows.filter(
    (r) =>
      (category === 'Categorias' ||
        (category === 'Possíveis transferências'
          ? r.transfer
          : category === r.category)) &&
      (!query.trim() ||
        [
          r.title,
          r.category,
          r.account,
          r.date,
          short(r.date),
          money(r.minor, r.currency),
        ]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  );
  const delta =
    graph.length > 1 ? graph[graph.length - 1].minor - graph[0].minor : null;
  if (!links.length) return null;
  return (
    <>
      <UI.Card style={{ backgroundColor: '#10584e', gap: 9, padding: 18 }}>
        <Text style={{ color: '#b8f5de', fontWeight: '700' }}>
          {uid === 'demo' ? 'DEMONSTRAÇÃO' : 'PESSOAL · SÓ LEITURA'}
        </Text>
        <Text style={{ color: 'white', fontSize: 15 }}>
          {complete
            ? 'Saldo agregado'
            : subtotal !== null
              ? 'Subtotal · cobertura parcial'
              : 'Saldo agregado indisponível'}
        </Text>
        {subtotal !== null && (
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ color: 'white', fontWeight: '800', fontSize: 31 }}
          >
            {money(subtotal)}
          </Text>
        )}
        <Text style={{ color: 'white', lineHeight: 20 }}>
          {count} de {expected} contas com saldo
          {count > 0 && subtotal === null
            ? ' · Tipos ou moedas incompatíveis'
            : ''}
          {!complete ? ' · Sem estimativas para valores em falta' : ''}
        </Text>
        <Text style={{ color: '#d3f4e9' }}>
          Saldos bancários · sem títulos nem registos da casa
        </Text>
        {!!stamps.length && (
          <Text style={{ color: '#d3f4e9' }}>
            Consulta mais antiga incluída ·{' '}
            {new Date(Math.min(...stamps)).toLocaleString('pt-PT')}
          </Text>
        )}
      </UI.Card>
      <UI.Card style={{ gap: 12 }}>
        {!compact && (
          <>
            <Choices
              title="Banco"
              values={['Todos', ...links.map((l) => l.bank)]}
              value={bank}
              change={(v) => {
                chooseBank(v);
                chooseAccount('Todas');
                more(12);
              }}
            />
            <Choices
              title="Conta"
              values={[
                'Todas',
                ...accounts
                  .filter((x) => bank === 'Todos' || x.bank === bank)
                  .map((x) => x.name),
              ]}
              value={account}
              change={(v) => {
                chooseAccount(v);
                more(12);
              }}
            />
          </>
        )}
        <Choices
          title="Período"
          values={periods}
          value={period}
          change={(v) => {
            choosePeriod(v);
            more(12);
          }}
        />
        <Heading title="Evolução do saldo" />
        {delta === null ? (
          <Text style={s.small}>
            {complete
              ? 'O gráfico aparece após dois dias com saldos comparáveis.'
              : 'Seleciona uma conta com saldo para acompanhar a evolução.'}
          </Text>
        ) : (
          <>
            <Text style={[s.name, { color: delta < 0 ? c.coral : c.primary }]}>
              {delta > 0 ? '+' : ''}
              {money(delta)} · {graph.length} dias com registo
            </Text>
            <View
              style={{
                flexDirection: 'row',
                height: 80,
                alignItems: 'flex-end',
                gap: graph.length > 60 ? 0 : 2,
              }}
            >
              {graph.map((p, i) => (
                <View
                  key={p.date}
                  accessible
                  accessibilityLabel={p.date + ' ' + money(p.minor)}
                  style={{
                    flex: 1,
                    borderRadius: 4,
                    height:
                      hi === lo ? 48 : 10 + (70 * (p.minor - lo)) / (hi - lo),
                    backgroundColor:
                      i === graph.length - 1 ? c.primary : c.primary + '77',
                  }}
                />
              ))}
            </View>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              {[graph[0], graph[graph.length - 1]].map((p) => (
                <Text key={p.date} style={s.small}>
                  {short(p.date)} · {money(p.minor)}
                </Text>
              ))}
            </View>
            <Text style={s.small}>
              Cada barra representa um dia de consulta. Escala relativa ao
              mínimo do período.
            </Text>
          </>
        )}
      </UI.Card>
      <UI.Card style={{ gap: 10 }}>
        <Heading
          title={compact ? 'Últimos movimentos' : 'Movimentos multibanco'}
        />
        {!compact && (
          <>
            <Field
              label="Pesquisar"
              placeholder="Descrição, data ou valor"
              value={query}
              onChangeText={(v) => {
                search(v);
                more(12);
              }}
            />
            <Choices
              title="Categoria"
              value={category}
              values={[
                'Categorias',
                'Possíveis transferências',
                ...new Set(all.map((r) => r.category)),
              ]}
              change={(v) => {
                chooseCategory(v);
                more(12);
              }}
            />
            <Text style={s.small}>
              {filtered.length} movimentos · {period}
            </Text>
          </>
        )}
        {selected.some((x) => x.ambiguous) && (
          <Text style={s.small}>
            Há correspondências ambíguas. A lista privilegia os extratos e
            conserva as duas fontes.
          </Text>
        )}
        {period === '2026' && (
          <Text style={s.small}>
            Movimentos de 2026 · o saldo no topo é atual. As categorias
            automáticas são sugestões locais.
          </Text>
        )}
        {error && <Text style={s.small}>Notas locais indisponíveis.</Text>}
        {(selected.some((x) => x.incomplete) || selected.length < expected) && (
          <Text style={{ color: c.amber }}>
            Histórico parcial. Há dados em falta.
          </Text>
        )}
        {!filtered.length && (
          <Text style={s.small}>Sem movimentos disponíveis nesta seleção.</Text>
        )}
        {filtered.slice(0, compact ? 3 : limit).map((r, i) => (
          <View key={i} style={[s.row, { gap: 8, paddingVertical: 6 }]}>
            <MovementIcon category={r.category} income={r.minor > 0} />
            <View style={s.grow}>
              <Text style={s.label}>{r.title}</Text>
              <Text style={s.small}>
                {short(r.date)} · {r.account}
              </Text>
              <Text style={s.small}>
                {r.transfer ? 'Possível transferência interna' : r.category}
              </Text>
            </View>
            <Text
              style={[
                s.label,
                { maxWidth: '40%', color: r.minor > 0 ? c.primary : c.ink },
              ]}
            >
              {r.minor > 0 ? '+' : ''}
              {money(r.minor, r.currency)}
            </Text>
          </View>
        ))}
        {!compact && filtered.length > limit && (
          <UI.Button
            variant="secondary"
            label="Ver mais"
            onPress={() => more(limit + 25)}
          />
        )}
      </UI.Card>
    </>
  );
}
