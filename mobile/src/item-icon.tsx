import React from 'react';
import { useProductPhoto } from './product-photos';
import { Image, StyleSheet, View } from 'react-native';
import { itemSymbol } from './item-symbol';
import { theme as c } from './theme';
import { Icon } from './ui';

const tones = {
  blue: [c.sky, c.marine],
  purple: [c.lilac, c.plum],
  green: [c.mint, c.leaf],
  orange: [c.blush, c.coral],
  gold: [c.warning, c.amber],
  neutral: [c.soft, c.muted],
} as const;

export function ItemIcon({
  name,
  barcodes = [],
  autoLoad = false,
}: {
  name: string;
  barcodes?: string[];
  autoLoad?: boolean;
}) {
  const { uri, rejectPhoto } = useProductPhoto(barcodes, autoLoad);
  const [glyph, tone] = itemSymbol(name);
  const [backgroundColor, color] = tones[tone];
  return (
    <View
      style={[styles.tile, { backgroundColor }]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {uri ? (
        <Image
          key={uri}
          source={{ uri }}
          resizeMode="contain"
          style={styles.photo}
          onError={rejectPhoto}
        />
      ) : glyph === 'milk-carton' ? (
        <View style={styles.carton}>
          <View style={styles.seal} />
          <View style={styles.fold} />
          <View style={styles.pack}>
            <Icon name="water" size={13} color={c.surface} />
          </View>
        </View>
      ) : (
        <Icon name={glyph} color={color} size={27} />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  photo: {
    height: 46,
    width: 46,
    backgroundColor: c.surface,
    borderRadius: 8,
  },
  tile: {
    overflow: 'hidden',
    height: 46,
    width: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carton: { alignItems: 'center' },
  seal: {
    width: 12,
    height: 3,
    borderTopLeftRadius: 1,
    borderTopRightRadius: 1,
    backgroundColor: c.marine,
  },
  fold: {
    borderBottomWidth: 5,
    borderBottomColor: c.marine,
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
    backgroundColor: c.marine,
  },
});
