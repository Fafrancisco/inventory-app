import { useState, type ComponentProps } from 'react';
import { Text, View, Pressable } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { s, theme as c } from './inventory/theme';
import { UI, Tool } from './controls';
import { today, type ledger } from './money/book';
import { trend } from './money/trend';
type Glyph = ComponentProps<typeof Icon>['name'];
const fmt = new Intl.NumberFormat('pt-PT', {
  style: 'currency',
  currency: 'EUR',
});
const money = (n: number) => fmt.format(n / 100);
export function Badge({ icon, tone = 0 }: { icon: Glyph; tone?: number }) {
  const [bg, ink] = [
    [c.highlight, c.primary],
    [c.sky, c.marine],
    [c.warning, c.amber],
    [c.lilac, c.plum],
    [c.blush, c.coral],
  ][tone % 5];
  return (
    <View
      style={{
        borderRadius: 14,
        backgroundColor: bg,
        width: 40,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} color={ink} size={22} />
    </View>
  );
}
export function MovementIcon({
  category,
  income,
}: {
  category?: string;
  income: boolean;
}) {
  const index = [
    'Alimentação',
    'Casa',
    'Transportes',
    'Saúde',
    'Lazer',
  ].indexOf(category || '');
  const icons: Glyph[] = [
    'basket-outline',
    'home-outline',
    'train',
    'medical-bag',
    'ticket-outline',
  ];
  return (
    <Badge
      icon={income ? 'arrow-bottom-left' : icons[index] || 'arrow-top-right'}
      tone={income ? 0 : index < 0 ? 1 : index}
    />
  );
}
export function Heading({
  title,
  action,
  on,
}: {
  title: string;
  action?: string;
  on?: () => void;
}) {
  return (
    <View style={s.row}>
      <Text accessibilityRole="header" style={[s.heading, s.grow]}>
        {title}
      </Text>
      {on && (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={on}>
          <Text style={[s.link, { fontSize: 13 }]}>{action} ›</Text>
        </Pressable>
      )}
    </View>
  );
}
type Book = ReturnType<typeof ledger>;
export function Recent({
  lines,
  accounts,
  on,
}: {
  lines: Book['lines'];
  accounts: Book['accounts'];
  on: () => void;
}) {
  return (
    <UI.Card>
      <Heading title="Últimos movimentos" action="Ver todos" on={on} />
      {lines.slice(0, 4).map((l, i) => (
        <View style={[s.row, { paddingVertical: 6 }]} key={i}>
          <MovementIcon category={l.category} income={l.cents > 0} />
          <View style={s.grow}>
            <Text numberOfLines={1} style={s.label}>
              {l.label}
            </Text>
            <Text style={s.small}>
              {l.date.slice(5).split('-').reverse().join('/')} ·{' '}
              {accounts.get(l.account)?.name}
            </Text>
          </View>
          <Text style={[s.label, { color: l.cents > 0 ? c.primary : c.ink }]}>
            {l.cents > 0 ? '+' : ''}
            {money(l.cents)}
          </Text>
        </View>
      ))}
      {!lines.length && <Text style={s.body}>Sem movimentos registados.</Text>}
    </UI.Card>
  );
}
export function Overview({
  accounts,
  lines,
  go,
  home = false,
}: {
  accounts: Book['accounts'];
  lines: Book['lines'];
  go: (page: string) => void;
  home?: boolean;
}) {
  const [period, choose] = useState(30),
    [width, measure] = useState(0),
    [hidden, hide] = useState(false);
  const balance = [...accounts.values()].reduce((v, a) => v + a.balance, 0);
  const data = trend(balance, lines, today(), period);
  const values = data.map((x) => x.value),
    lo = Math.min(...values),
    hi = Math.max(...values),
    last = values.length - 1,
    delta = values[last] - values[0];
  const dx = width / last;
  const y = (i: number) =>
    hi === lo ? 36 : 8 + (56 * (hi - values[i])) / (hi - lo);
  return (
    <>
      <UI.Card style={{ gap: 10 }}>
        <Heading
          title="Resumo financeiro"
          action={home ? 'Ver finanças' : 'Movimentos'}
          on={() => go(home ? 'Resumo' : 'Movimentos')}
        />
        {!accounts.size ? (
          <>
            <Text style={s.body}>
              Ainda não há contas no registo partilhado da casa. As contas
              bancárias são pessoais.
            </Text>
            <UI.Button
              label="Ver os meus bancos"
              variant="secondary"
              onPress={() => go('Bancos')}
            />
          </>
        ) : (
          <>
            <View style={[s.row, { marginBottom: -12, marginTop: -6 }]}>
              <Text style={[s.body, s.grow]}>Saldo da casa · até hoje</Text>
              <Tool
                label={hidden ? 'Mostrar resumo' : 'Ocultar resumo'}
                icon={hidden ? 'eye-off-outline' : 'eye-outline'}
                onPress={() => hide(!hidden)}
              />
            </View>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[s.title, { fontSize: 32 }]}
            >
              {hidden ? '••••••' : money(values[last])}
            </Text>
            {!hidden && (
              <>
                <Text
                  style={{
                    color: delta < 0 ? c.coral : c.primary,
                    fontWeight: '700',
                  }}
                >
                  {delta > 0 ? '+' : ''}
                  {money(delta)} no período
                </Text>
                <View
                  accessible
                  accessibilityLabel="Evolução do saldo da casa"
                  style={{ height: 82, marginHorizontal: 5 }}
                  onLayout={(e) => measure(e.nativeEvent.layout.width)}
                >
                  {width > 0 &&
                    values.slice(1).map((_, i) => {
                      const a = y(i),
                        b = y(i + 1),
                        len = Math.hypot(dx, b - a);
                      return (
                        <View
                          key={i}
                          style={{ position: 'absolute', left: i * dx, top: 0 }}
                        >
                          {[0, 1, 2, 3].map((j) => (
                            <View
                              key={j}
                              style={{
                                position: 'absolute',
                                bottom: -82,
                                left: (j * dx) / 4,
                                width: dx / 4 + 0.3,
                                height: 82 - a - ((b - a) * (j + 0.5)) / 4,
                                backgroundColor: c.primary,
                                opacity: 0.09,
                              }}
                            />
                          ))}
                          <View
                            style={{
                              position: 'absolute',
                              height: 3,
                              width: len + 1,
                              left: (dx - len) / 2 - 0.5,
                              top: (a + b) / 2 - 1.5,
                              backgroundColor: c.primary,
                              borderRadius: 2,
                              transform: [
                                { rotate: Math.atan2(b - a, dx) + 'rad' },
                              ],
                            }}
                          />
                        </View>
                      );
                    })}
                  <View
                    style={{
                      position: 'absolute',
                      right: -5,
                      top: y(last) - 5,
                      width: 10,
                      height: 10,
                      borderRadius: 6,
                      backgroundColor: c.primary,
                    }}
                  />
                </View>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  {[0, Math.floor(last / 2), last].map((i) => (
                    <Text key={i} style={s.small}>
                      {data[i].date.slice(5).split('-').reverse().join('/')}
                    </Text>
                  ))}
                </View>
                <View
                  style={{
                    padding: 3,
                    borderRadius: 14,
                    backgroundColor: c.soft,
                    flexDirection: 'row',
                  }}
                >
                  {[7, 30, 6].map((p) => (
                    <Pressable
                      key={p}
                      accessibilityRole="button"
                      accessibilityState={{ selected: p === period }}
                      onPress={() => choose(p)}
                      style={{
                        flex: 1,
                        borderRadius: 12,
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: 40,
                        backgroundColor: period === p ? c.highlight : c.soft,
                      }}
                    >
                      <Text
                        style={[
                          s.label,
                          { color: p === period ? c.primary : c.muted },
                        ]}
                      >
                        {p === 6 ? '6 meses' : p + ' dias'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            <Text style={s.small}>
              Registos partilhados · sem saldos bancários pessoais
            </Text>
            <UI.Button
              label="Ver os meus bancos"
              variant="secondary"
              onPress={() => go('Bancos')}
            />
          </>
        )}
      </UI.Card>
      {home && !hidden && accounts.size > 0 && (
        <Recent lines={lines} accounts={accounts} on={() => go('Movimentos')} />
      )}
    </>
  );
}
