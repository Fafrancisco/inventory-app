import React from 'react';
import { StyleSheet, View } from 'react-native';
import { itemSymbol } from './item-symbol';
import { theme as c } from './theme';
import { Icon } from './ui';

const tones = {
  blue: [c.highlight, c.primary],
  green: [c.mint, c.leaf],
  orange: [c.blush, c.coral],
  gold: [c.warning, c.amber],
  neutral: [c.soft, c.muted],
} as const;

export function ItemIcon({ name }: { name: string }) {
  const [glyph, tone] = itemSymbol(name);
  const [backgroundColor, color] = tones[tone];
  return (
    <View
      style={[styles.tile, { backgroundColor }]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {glyph === 'milk-carton' ? (
        <View style={styles.carton}>
          <View style={styles.seal} />
          <View style={styles.fold} />
          <View style={styles.pack}>
            <Icon name="water" size={13} color={c.surface} />
          </View>
        </View>
      ) : (
        <Icon name={glyph} color={color} size={25} />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  tile: {
    height: 42,
    width: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carton: { alignItems: 'center' },
  seal: {
    width: 12,
    height: 3,
    borderTopLeftRadius: 1,
    borderTopRightRadius: 1,
    backgroundColor: c.primary,
  },
  fold: {
    borderBottomWidth: 5,
    borderBottomColor: c.primary,
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    width: 18,
    marginTop: 1,
  },
  pack: {
    marginTop: 1,
    width: 18,
    height: 16,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primary,
  },
});
