// A labelled text field. The border turns to the accent while it's being typed in.
import { useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/lib/theme';
import { font, radius, space } from './tokens';
import { Txt } from './Txt';

export function Field({ label, hint, error, right, style, onFocus, onBlur, ...input }: TextInputProps & { label?: string; hint?: string; error?: string; right?: ReactNode }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Txt variant="callout" weight="medium" color={t.muted}>
          {label}
        </Txt>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 50,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: error ? t.danger : focused ? t.primary : t.borderStrong,
          backgroundColor: t.surface,
          paddingHorizontal: space.md + 2,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={t.faint}
          selectionColor={t.primary}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[{ flex: 1, color: t.text, fontFamily: font.regular, fontSize: 16, paddingVertical: 12 }, style]}
        />
        {right}
      </View>
      {error ? (
        <Txt variant="caption" color={t.danger} accessibilityRole="alert">
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="caption" color={t.faint}>
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}
