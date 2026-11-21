// The files attached to a message being written: name, size and a button to take each one off.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PendingFile } from '@/lib/compose';
import { fileSize } from '@/lib/base64';
import { useTheme } from '@/lib/theme';

export function AttachmentChips({ files, onRemove, disabled }: { files: PendingFile[]; onRemove: (key: string) => void; disabled?: boolean }) {
  const t = useTheme();
  if (!files.length) return null;
  return (
    <View style={styles.list}>
      {files.map((f) => (
        <View key={f.key} style={[styles.chip, { backgroundColor: t.surface2, borderColor: t.border }]}>
          <View style={styles.text}>
            <Text style={{ color: t.text, fontSize: 13 }} numberOfLines={1} ellipsizeMode="middle">
              {f.filename}
            </Text>
            {f.size > 0 ? <Text style={{ color: t.muted, fontSize: 12 }}>{fileSize(f.size)}</Text> : null}
          </View>
          <Pressable
            onPress={() => onRemove(f.key)}
            disabled={disabled}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${f.filename}`}
            style={({ pressed }) => [styles.remove, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
          >
            <Text style={{ color: t.muted, fontSize: 18, lineHeight: 20 }}>×</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 },
  text: { flexShrink: 1, maxWidth: 220 },
  remove: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
});
