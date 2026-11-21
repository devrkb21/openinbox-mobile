// Grouped rows, as in Settings and the admin screens: a titled card of rows, each with a label,
// an optional second line, something on the right, and an optional action.
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';

export function Section({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: t.muted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>{children}</View>
      {note ? <Text style={[styles.note, { color: t.faint }]}>{note}</Text> : null}
    </View>
  );
}

export function Row({ label, detail, right, onPress, danger, first }: { label: string; detail?: string | null; right?: ReactNode; onPress?: () => void; danger?: boolean; first?: boolean }) {
  const t = useTheme();
  const body = (
    <>
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: danger ? t.danger : t.text }]} numberOfLines={2}>
          {label}
        </Text>
        {detail ? (
          <Text style={[styles.detail, { color: t.muted }]} numberOfLines={3}>
            {detail}
          </Text>
        ) : null}
      </View>
      {right}
      {onPress ? <Text style={[styles.chevron, { color: t.faint }]}>›</Text> : null}
    </>
  );
  const border = first ? null : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border };
  if (!onPress) return <View style={[styles.row, border]}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, border, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
      {body}
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'primary' }) {
  const t = useTheme();
  const colors = {
    neutral: { bg: t.surface2, fg: t.muted },
    good: { bg: `${t.success}26`, fg: t.success },
    warn: { bg: '#f59e0b26', fg: t.dark ? '#fbbf24' : '#b45309' },
    bad: { bg: `${t.danger}26`, fg: t.danger },
    primary: { bg: `${t.primary}26`, fg: t.primary },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: colors.bg }]}>
      <Text style={[styles.badgeText, { color: colors.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, paddingHorizontal: 4 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  note: { fontSize: 12.5, lineHeight: 17, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 48 },
  rowText: { flex: 1, gap: 2 },
  label: { fontSize: 15 },
  detail: { fontSize: 13, lineHeight: 18 },
  chevron: { fontSize: 22, marginLeft: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  badgeText: { fontSize: 12, fontWeight: '600' },
});
