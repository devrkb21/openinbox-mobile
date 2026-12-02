// The earlier names of the shared pieces, now drawn by the design system in @/ui. New code imports
// from @/ui directly.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { Chip as UiChip, Txt } from '@/ui';

export { Button } from '@/ui/Button';
export { Field } from '@/ui/Field';

export function ErrorText({ children }: { children: ReactNode }) {
  const t = useTheme();
  if (!children) return null;
  return (
    <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
      {children}
    </Txt>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, backgroundColor: t.bg }}>{children}</View>;
}

export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return <UiChip label={label} active={active} onPress={onPress} />;
}
