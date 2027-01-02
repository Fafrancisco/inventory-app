import { createNativeUI, createTheme } from '@fafrancisco/ui-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { TextInputProps } from 'react-native';
import { theme as c, s } from './inventory/theme';

import { themed } from './appearance';
export const UI = themed(() =>
  createNativeUI(
    createTheme({
      colors: {
        background: c.soft,
        surface: c.surface,
        text: c.ink,
        muted: c.muted,
        primary: c.primary,
        onPrimary: c.surface,
        tint: c.highlight,
        border: c.border,
        input: c.surface,
        error: c.error,
        focus: c.primary,
        track: c.soft,
      },
      radius: { button: 15, card: 20, field: 14, tab: 16 },
      text: { weight: '700', body: 15 },
      touch: 48,
    }),
  ),
);
type Glyph = ComponentProps<typeof Icon>['name'];
type Action = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  busy?: boolean;
};
export function Button({
  secondary,
  icon,
  ...action
}: Action & { secondary?: boolean; icon?: Glyph }) {
  return (
    <UI.Button
      {...action}
      variant={secondary ? 'secondary' : 'primary'}
      icon={
        icon ? (
          <Icon
            name={icon}
            size={21}
            color={secondary ? c.primary : c.surface}
          />
        ) : undefined
      }
    />
  );
}
export function Tool({
  icon,
  solid,
  ...action
}: Action & { icon: Glyph; solid?: boolean }) {
  return (
    <UI.IconButton
      {...action}
      style={[
        s.touch,
        solid && { backgroundColor: c.primary, borderRadius: 16 },
      ]}
      icon={
        <Icon name={icon} size={24} color={solid ? c.surface : c.primary} />
      }
    />
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <UI.Field
      label={label}
      testID={'field-' + label}
      selectTextOnFocus={props.keyboardType === 'decimal-pad'}
      placeholderTextColor={c.muted}
      {...props}
    />
  );
}
export function ErrorText(props: ComponentProps<typeof UI.ErrorText>) {
  return <UI.ErrorText {...props} />;
}
