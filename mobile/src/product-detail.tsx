import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { basis, type Rating } from './food-catalog';
import type { ProductStock } from './product-stock';
import { Button, Tool, Icon } from './ui';
import { s, theme as c } from './theme';

const grades: Record<string, string> = {
  A: '#00663F',
  B: '#528014',
  C: '#F4CC39',
  D: '#E97923',
  E: '#B52C39',
};
const processing = [
  '',
  'Não processado ou minimamente processado',
  'Ingrediente culinário processado',
  'Processado',
  'Ultraprocessado',
];

export function Nutrition({ rating }: { rating: Rating | null }) {
  if (
    !rating ||
    (!rating.grade &&
      !rating.nova &&
      rating.additives === null &&
      !rating.organic)
  )
    return <Text style={s.small}>Sem classificação na Open Food Facts</Text>;
  const { grade, nova, additives, organic } = rating;
  return (
    <View style={s.stack}>
      {grade ? (
        <View
          accessible
          accessibilityLabel={'Nutri-Score ' + grade + ', numa escala de A a E'}
          style={[s.row, { flexWrap: 'wrap' }]}
        >
          <Text style={s.label}>Nutri-Score</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            {Object.keys(grades).map((letter) => {
              const selected = letter === grade;
              return (
                <Text
                  key={letter}
                  style={{
                    backgroundColor: grades[letter],
                    color:
                      letter === 'C' || letter === 'D' ? '#18202A' : '#FFF',
                    borderRadius: selected ? 8 : 4,
                    paddingVertical: selected ? 6 : 3,
                    minWidth: selected ? 36 : 24,
                    fontWeight: '800',
                    fontSize: selected ? 20 : 13,
                    textAlign: 'center',
                  }}
                >
                  {letter}
                </Text>
              );
            })}
          </View>
        </View>
      ) : (
        <Text style={s.small}>Nutri-Score indisponível</Text>
      )}
      {nova !== null && (
        <Text style={s.small}>
          NOVA {nova} · {processing[nova]}
        </Text>
      )}
      {(additives !== null || organic) && (
        <Text style={s.small}>
          {[
            additives !== null ? 'Aditivos identificados: ' + additives : '',
            organic ? 'Biológico' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      )}
    </View>
  );
}

export type Result = Rating | string | null | undefined;
function State({
  result,
  retry,
  prefix = '',
}: {
  result: Result;
  retry: () => void;
  prefix?: string;
}) {
  if (typeof result === 'string')
    return (
      <View style={s.stack}>
        <Text style={s.error}>
          {prefix}
          {result}
        </Text>
        <Button label="Tentar novamente" secondary onPress={retry} />
      </View>
    );
  if (!result)
    return (
      <Text style={s.body}>
        {prefix}
        {result === null
          ? 'Este código ainda não tem ficha na Open Food Facts.'
          : 'A consultar a ficha…'}
      </Text>
    );
  return null;
}

function Brand({ product, result }: { product: ProductStock; result: Result }) {
  const [failed, setFailed] = useState(false);
  const photo = typeof result === 'object' && result?.photo;
  return (
    <View style={s.stack}>
      {photo && !failed ? (
        <Image
          source={{ uri: photo }}
          style={{ width: '100%', height: 112 }}
          resizeMode="contain"
          onError={() => setFailed(true)}
          accessibilityLabel={product.name}
        />
      ) : null}
      <Text style={s.name}>{product.brand || 'Marca desconhecida'}</Text>
      <Text style={s.body}>
        {[product.name, product.size].filter(Boolean).join(' · ')}
      </Text>
      <Text style={s.small}>EAN {product.barcode}</Text>
    </View>
  );
}

function portion(r: Rating, p: ProductStock) {
  const catalogue = basis(r.quantity);
  const manual = basis(p.size);
  return catalogue && manual && catalogue !== manual
    ? null
    : (catalogue ?? manual);
}
function amount(row: Rating['rows'][number]) {
  return row.value === null
    ? '—'
    : String(row.value).replace('.', ',') + ' ' + row.unit;
}
const nutrientIcons = {
  'energy-kcal': 'fire',
  fat: 'water-outline',
  'saturated-fat': 'water',
  carbohydrates: 'barley',
  sugars: 'cube-outline',
  fiber: 'leaf',
  proteins: 'arm-flex-outline',
  salt: 'shaker-outline',
} as const;

function Table({
  left,
  right,
  unit,
}: {
  left: Rating;
  right?: Rating;
  unit: string | null;
}) {
  const available = left.rows.filter(
    (row, i) => row.value !== null || (right && right.rows[i].value !== null),
  );
  return (
    <View style={s.stack}>
      <Text style={s.name}>Informação nutricional</Text>
      <Text style={s.small}>
        {unit
          ? 'Por ' + unit
          : 'Base de referência por confirmar (100 g ou 100 ml)'}{' '}
        · — sem dados
      </Text>
      {right && (
        <View style={s.row}>
          <View style={{ flex: 1.4 }} />
          {['A', 'B'].map((letter) => (
            <Text
              key={letter}
              style={[s.label, { flex: 1, textAlign: 'right' }]}
            >
              {letter}
            </Text>
          ))}
        </View>
      )}
      {!available.length && (
        <Text style={s.body}>Sem valores nutricionais disponíveis.</Text>
      )}
      {available.map((row) => {
        const other = right?.rows.find((r) => r.id === row.id);
        const level = row.level;
        return (
          <View key={row.id} style={[s.row, s.line]}>
            {!right && (
              <View style={[s.tint, { padding: 8, borderRadius: 12 }]}>
                <Icon
                  name={nutrientIcons[row.id]}
                  size={20}
                  color={c.primary}
                />
              </View>
            )}
            <View style={{ flex: 1.4 }}>
              <Text style={s.label}>{row.label}</Text>
              {!right && level && (
                <Text
                  style={[
                    s.small,
                    {
                      color:
                        level === 'low'
                          ? c.leaf
                          : level === 'high'
                            ? c.error
                            : c.amber,
                    },
                  ]}
                >
                  ● Teor{' '}
                  {level === 'low'
                    ? 'baixo'
                    : level === 'high'
                      ? 'elevado'
                      : 'moderado'}
                </Text>
              )}
            </View>
            <Text
              style={[s.name, { flex: 1, textAlign: 'right', fontSize: 15 }]}
            >
              {amount(row)}
            </Text>
            {other && (
              <Text
                style={[s.name, { flex: 1, textAlign: 'right', fontSize: 15 }]}
              >
                {amount(other)}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={s.stack}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={[s.row, s.line]}
        onPress={() => setExpanded(!expanded)}
      >
        <Text style={[s.name, s.grow]}>{title}</Text>
        <Icon
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={24}
          color={c.primary}
        />
      </Pressable>
      {expanded && (
        <Text selectable style={s.body}>
          {body}
        </Text>
      )}
    </View>
  );
}

export function ProductDetail({
  product,
  products,
  results,
  close,
  retry,
}: {
  product: ProductStock;
  products: ProductStock[];
  results: Record<string, Result>;
  close: () => void;
  retry: () => void;
}) {
  const [comparing, setComparing] = useState(false);
  const [selected, setSelected] = useState('');
  const others = products
    .filter((p) => p.barcode !== product.barcode)
    .sort((a, b) => b.count - a.count);
  const other = comparing
    ? (others.find((p) => p.barcode === selected) ?? others[0])
    : undefined;
  const first = results[product.barcode];
  const second = other ? results[other.barcode] : undefined;
  const left = typeof first === 'object' ? first : null;
  const right = typeof second === 'object' ? second : null;
  const unit = left ? portion(left, product) : null;
  const back = () => (other ? setComparing(false) : close());
  return (
    <Modal animationType="slide" onRequestClose={back}>
      <SafeAreaView style={s.screen}>
        <View style={[s.row, { paddingHorizontal: 14, paddingVertical: 8 }]}>
          <Tool label="Voltar" icon="arrow-left" onPress={back} />
          <Text style={[s.heading, s.grow]}>
            {other ? 'Comparar marcas' : 'Ficha do produto'}
          </Text>
        </View>
        <ScrollView
          key={other?.barcode ?? product.barcode}
          contentContainerStyle={s.content}
        >
          {other && others.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {others.map((p) => (
                <Button
                  key={p.barcode}
                  secondary={other.barcode !== p.barcode}
                  label={[p.brand || p.name, p.size, p.barcode.slice(-4)]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={() => setSelected(p.barcode)}
                />
              ))}
            </ScrollView>
          )}
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <View style={[s.stack, s.grow]}>
              {other && <Text style={s.link}>A</Text>}
              <Brand product={product} result={first} />
            </View>
            {other && (
              <View style={[s.stack, s.grow]}>
                <Text style={s.link}>B</Text>
                <Brand key={other.barcode} product={other} result={second} />
              </View>
            )}
          </View>
          {!other && others.length > 0 && (
            <Button
              icon="compare-horizontal"
              label="Comparar marcas"
              onPress={() => setComparing(true)}
            />
          )}
          {!other && !others.length && (
            <Text style={s.small}>
              Associa outra embalagem a este artigo para comparar marcas.
            </Text>
          )}
          <State prefix={other ? 'A · ' : ''} result={first} retry={retry} />
          {other && <State prefix="B · " result={second} retry={retry} />}
          {!other && left && (
            <>
              <View style={s.note}>
                <Nutrition rating={left} />
              </View>
              <Table left={left} unit={unit} />
              <Section
                title="Ingredientes"
                body={left.ingredients || 'Ingredientes indisponíveis.'}
              />
              <Section
                title="Aditivos"
                body={
                  left.codes.join(' · ') ||
                  (left.additives === 0
                    ? 'Nenhum aditivo identificado.'
                    : 'Lista de aditivos indisponível.')
                }
              />
            </>
          )}
          {other && left && right && (
            <>
              <View style={s.note}>
                <View style={s.row}>
                  <View style={{ flex: 1.4 }} />
                  {['A', 'B'].map((letter) => (
                    <Text
                      key={letter}
                      style={[s.link, s.grow, { textAlign: 'right' }]}
                    >
                      {letter}
                    </Text>
                  ))}
                </View>
                {['Nutri-Score', 'NOVA', 'Aditivos'].map((label, i) => (
                  <View key={label} style={s.row}>
                    <Text style={{ ...s.label, flex: 1.4 }}>{label}</Text>
                    {[left, right].map((r, j) => (
                      <Text
                        key={j}
                        style={[s.name, s.grow, { textAlign: 'right' }]}
                      >
                        {[r.grade, r.nova, r.additives][i] ?? '—'}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
              {unit && unit === portion(right, other) ? (
                <Table left={left} right={right} unit={unit} />
              ) : (
                <Text style={s.body}>
                  Para comparar nutrientes, as duas embalagens precisam de
                  indicar a mesma unidade de referência (100 g ou 100 ml).
                </Text>
              )}
            </>
          )}
          <Text style={s.small}>
            Dados e imagens · Open Food Facts · ODbL / CC BY-SA. Confirma os
            ingredientes e alergénios no rótulo.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
