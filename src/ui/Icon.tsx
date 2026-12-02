// Icons are Lucide's, the same set as the OpenInbox web app: <Icon icon={Archive} />. One stroke
// width everywhere keeps them looking like a family.
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/lib/theme';
import { HIT, radius } from './tokens';
import { Tap } from './Tap';

export type { LucideIcon };

export function Icon({ icon: Glyph, size = 20, color, strokeWidth = 1.75, fill }: { icon: LucideIcon; size?: number; color?: string; strokeWidth?: number; fill?: string }) {
  const t = useTheme();
  return <Glyph size={size} color={color ?? t.text} strokeWidth={strokeWidth} fill={fill ?? 'none'} />;
}

// An icon to press, with a full-size touch target and a label for screen readers.
export function IconButton({
  icon,
  label,
  onPress,
  color,
  size = 22,
  disabled,
  tone = 'plain',
  fill,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
  // 'soft' sits on a round tinted background.
  tone?: 'plain' | 'soft';
  fill?: string;
}) {
  const t = useTheme();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      scale={0.88}
      style={{ width: HIT, height: HIT, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: tone === 'soft' ? t.surface2 : 'transparent' }}
    >
      <Icon icon={icon} size={size} color={color ?? t.text} fill={fill} />
    </Tap>
  );
}
