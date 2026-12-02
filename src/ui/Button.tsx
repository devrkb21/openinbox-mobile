// The app's buttons: one filled primary action per screen, tonal or plain for the rest.
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/lib/theme';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { radius, space } from './tokens';
import { Txt } from './Txt';

export type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSoft';

export function Button({
  title,
  onPress,
  kind = 'primary',
  size = 'lg',
  icon,
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  // lg fills forms; md and sm sit in rows and bars.
  size?: 'lg' | 'md' | 'sm';
  icon?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const colors = {
    primary: { bg: t.primary, fg: t.primaryText },
    secondary: { bg: t.surface2, fg: t.text },
    ghost: { bg: 'transparent', fg: t.primary },
    danger: { bg: t.danger, fg: '#ffffff' },
    dangerSoft: { bg: t.dangerSoft, fg: t.danger },
  }[kind];
  const height = size === 'lg' ? 50 : size === 'md' ? 42 : 34;
  const off = disabled || loading;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={off ? undefined : onPress}
      disabled={off}
      haptic
      style={[
        { height, borderRadius: size === 'sm' ? radius.sm : radius.md, paddingHorizontal: size === 'sm' ? space.md : space.xl, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.fg} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          {icon ? <Icon icon={icon} size={size === 'sm' ? 16 : 18} color={colors.fg} strokeWidth={2} /> : null}
          <Txt variant={size === 'sm' ? 'callout' : 'body'} weight="semibold" color={colors.fg} numberOfLines={1}>
            {title}
          </Txt>
        </View>
      )}
    </Tap>
  );
}
