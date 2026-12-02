// What a screen shows instead of content: an empty state, an error, and placeholder rows while a
// list loads.
import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { CircleAlert, type LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/lib/theme';
import { Button } from './Button';
import { Icon } from './Icon';
import { radius, space } from './tokens';
import { Txt } from './Txt';

export function EmptyState({ icon, title, text, action, tone = 'neutral' }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode; tone?: 'neutral' | 'danger' | 'primary' }) {
  const t = useTheme();
  const colors = { neutral: { bg: t.surface2, fg: t.muted }, danger: { bg: t.dangerSoft, fg: t.danger }, primary: { bg: t.primarySoft, fg: t.primary } }[tone];
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: space.xxxl, paddingVertical: 48, gap: space.md }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs }}>
        <Icon icon={icon} size={28} color={colors.fg} />
      </View>
      <Txt variant="headline" align="center">
        {title}
      </Txt>
      {text ? (
        <Txt variant="callout" color={t.muted} align="center" style={{ maxWidth: 320 }}>
          {text}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: space.sm, alignSelf: 'stretch', maxWidth: 320, width: '100%', marginHorizontal: 'auto' }}>{action}</View> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <EmptyState icon={CircleAlert} tone="danger" title="Something went wrong" text={message} action={onRetry ? <Button title="Try again" kind="secondary" size="md" onPress={onRetry} /> : undefined} />;
}

// A grey block that breathes while something loads.
export function Skeleton({ width, height = 12, round = radius.sm }: { width: DimensionValue; height?: number; round?: number }) {
  const t = useTheme();
  const pulse = useSharedValue(0.55);
  useEffect(() => {
    pulse.set(withRepeat(withTiming(1, { duration: 800 }), -1, true));
  }, [pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return <Animated.View style={[{ width, height, borderRadius: round, backgroundColor: t.surface3 }, style]} />;
}

// Placeholder rows shaped like a list of conversations.
export function ListSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading" style={{ paddingTop: space.sm }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14 }}>
          <Skeleton width={40} height={40} round={20} />
          <View style={{ flex: 1, gap: 9, paddingTop: 3 }}>
            <Skeleton width={i % 2 ? '45%' : '60%'} height={13} />
            <Skeleton width="85%" />
            <Skeleton width={i % 3 ? '70%' : '50%'} />
          </View>
        </View>
      ))}
    </View>
  );
}
