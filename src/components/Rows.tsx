// Grouped rows, as in Settings and the admin screens: a titled card of rows, each with a label,
// an optional second line, an optional icon, something on the right, and an optional action.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/lib/theme';
import { Icon, radius, space, Tap, Txt } from '@/ui';

export { Badge } from '@/ui/Controls';

export function Section({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      {title ? (
        <Txt variant="overline" color={t.faint} style={{ paddingHorizontal: space.md }}>
          {title}
        </Txt>
      ) : null}
      <View style={{ backgroundColor: t.surface, borderRadius: radius.lg, overflow: 'hidden' }}>{children}</View>
      {note ? (
        <Txt variant="caption" color={t.faint} style={{ paddingHorizontal: space.md }}>
          {note}
        </Txt>
      ) : null}
    </View>
  );
}

export function Row({
  label,
  detail,
  right,
  onPress,
  danger,
  first,
  icon,
  iconColor,
}: {
  label: string;
  detail?: string | null;
  right?: ReactNode;
  onPress?: () => void;
  danger?: boolean;
  first?: boolean;
  // A small tinted tile on the left.
  icon?: LucideIcon;
  iconColor?: string;
}) {
  const t = useTheme();
  const tint = danger ? t.danger : (iconColor ?? t.primary);
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, minHeight: 54 }}>
      {icon ? (
        <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: danger ? t.dangerSoft : t.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon icon={icon} size={17} color={tint} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="body" weight="medium" color={danger ? t.danger : t.text} numberOfLines={2}>
          {label}
        </Txt>
        {detail ? (
          <Txt variant="caption" color={t.muted} numberOfLines={3}>
            {detail}
          </Txt>
        ) : null}
      </View>
      {right}
      {onPress ? <Icon icon={ChevronRight} size={18} color={t.faint} /> : null}
    </View>
  );
  const line = first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: icon ? space.lg + 32 + space.md : space.lg }} />;
  if (!onPress) {
    return (
      <View>
        {line}
        {body}
      </View>
    );
  }
  return (
    <View>
      {line}
      <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} scale={1} highlight={t.surface2}>
        {body}
      </Tap>
    </View>
  );
}
