// Small controls: a chip to filter with, a badge, a segmented choice and a switch.
import { Switch as NativeSwitch, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/lib/theme';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { radius, space } from './tokens';
import { Txt } from './Txt';

export function Chip({ label, active, onPress, icon, count }: { label: string; active?: boolean; onPress?: () => void; icon?: LucideIcon; count?: number }) {
  const t = useTheme();
  const fg = active ? t.primarySoftText : t.muted;
  return (
    <Tap
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      disabled={!onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 34,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        backgroundColor: active ? t.primarySoft : t.surface2,
        opacity: 1,
      }}
    >
      {icon ? <Icon icon={icon} size={15} color={fg} /> : null}
      <Txt variant="callout" weight={active ? 'semibold' : 'medium'} color={fg}>
        {label}
      </Txt>
      {count ? (
        <Txt variant="caption" weight="semibold" color={fg}>
          {count}
        </Txt>
      ) : null}
    </Tap>
  );
}

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'primary';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = useTheme();
  const colors = {
    neutral: { bg: t.surface2, fg: t.muted },
    good: { bg: t.successSoft, fg: t.success },
    warn: { bg: t.warningSoft, fg: t.warning },
    bad: { bg: t.dangerSoft, fg: t.danger },
    primary: { bg: t.primarySoft, fg: t.primarySoftText },
  }[tone];
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.bg }}>
      <Txt variant="caption" weight="semibold" color={colors.fg}>
        {label}
      </Txt>
    </View>
  );
}

// A few choices side by side, one picked.
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', backgroundColor: t.surface2, borderRadius: radius.md, padding: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            scale={0.98}
            style={{ flex: 1, height: 36, borderRadius: radius.md - 3, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.surface : 'transparent' }}
          >
            <Txt variant="callout" weight={on ? 'semibold' : 'medium'} color={on ? t.text : t.muted}>
              {o.label}
            </Txt>
          </Tap>
        );
      })}
    </View>
  );
}

export function Switch({ value, onChange, label, disabled }: { value: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const t = useTheme();
  return <NativeSwitch accessibilityLabel={label} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ false: t.surface3, true: t.primary }} thumbColor="#ffffff" ios_backgroundColor={t.surface3} />;
}
