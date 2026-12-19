import React, { useState } from 'react';
import {
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { s, theme as c } from './theme';
export { Icon };
type Glyph = React.ComponentProps<typeof Icon>['name'];
type Action = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
};
export function Button({
  label,
  onPress,
  disabled,
  testID,
  secondary,
  icon,
}: Action & { secondary?: boolean; icon?: Glyph }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && s.tint,
        (disabled || pressed) && s.faded,
      ]}
    >
      {icon && (
        <Icon name={icon} size={21} color={secondary ? c.primary : c.surface} />
      )}
      <Text style={[s.buttonText, secondary && s.link]}>{label}</Text>
    </Pressable>
  );
}
export function Tool({
  icon,
  label,
  onPress,
  disabled,
  testID,
  solid,
}: Action & { icon: Glyph; solid?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        s.touch,
        solid && { backgroundColor: c.primary, borderRadius: 16 },
        (pressed || disabled) && s.faded,
      ]}
    >
      <Icon name={icon} color={solid ? c.surface : c.primary} size={24} />
    </Pressable>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const [active, setActive] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        testID={'field-' + label}
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        selectTextOnFocus={props.keyboardType === 'decimal-pad'}
        onFocus={() => setActive(true)}
        onBlur={() => setActive(false)}
        style={[s.input, active && s.focused]}
        {...props}
      />
    </View>
  );
}
export function ErrorText({ message }: { message?: string }) {
  return message ? (
    <Text
      selectable
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={s.error}
    >
      {message}
    </Text>
  ) : null;
}

// Two shelves of pantry staples, shared by onboarding and the empty inventory.
export function Pantry() {
  const shelves = [
    [
      ['bottle-tonic', c.primary],
      ['food-apple', c.coral],
      ['baguette', c.amber],
      ['sprout', c.leaf],
    ],
    [
      ['food-variant', c.leaf],
      ['cup-water', c.primary],
      ['carrot', c.coral],
      ['coffee', c.amber],
    ],
  ] as const;
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        alignSelf: 'center',
        width: 224,
        height: 196,
        borderTopLeftRadius: 112,
        borderTopRightRadius: 112,
        borderBottomLeftRadius: 24,
        borderBottomRightRadius: 24,
        backgroundColor: c.highlight,
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 30,
        gap: 16,
      }}
    >
      {shelves.map((shelf, i) => (
        <View key={i} style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', gap: 2 }}>
            {shelf.map(([name, color]) => (
              <Icon key={name} name={name} color={color} size={36} />
            ))}
          </View>
          <View
            style={{
              height: 6,
              width: 172,
              borderRadius: 4,
              backgroundColor: c.surface,
            }}
          />
        </View>
      ))}
    </View>
  );
}
