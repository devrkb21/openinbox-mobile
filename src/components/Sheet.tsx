// A list of choices sliding up from the bottom (More actions, Snooze until…, Send later…).
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';

export interface SheetOption {
  label: string;
  // A second line, such as the time a snooze ends.
  detail?: string;
  danger?: boolean;
  onPress: () => void;
}

export function Sheet({ visible, onClose, title, options, children }: { visible: boolean; onClose: () => void; title?: string; options?: SheetOption[]; children?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: t.surface, paddingBottom: 12 + insets.bottom }]}>
        <View style={[styles.grip, { backgroundColor: t.border }]} />
        {title ? <Text style={[styles.title, { color: t.muted }]}>{title}</Text> : null}
        <ScrollView style={{ maxHeight: 460 }}>
          {options?.map((o) => (
            <Pressable
              key={o.label}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              onPress={() => {
                onClose();
                o.onPress();
              }}
              style={({ pressed }) => [styles.option, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}
            >
              <Text style={{ color: o.danger ? t.danger : t.text, fontSize: 16 }}>{o.label}</Text>
              {o.detail ? <Text style={{ color: t.muted, fontSize: 13 }}>{o.detail}</Text> : null}
            </Pressable>
          ))}
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  grip: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  title: { fontSize: 13, fontWeight: '600', paddingHorizontal: 20, paddingVertical: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  option: { paddingHorizontal: 20, paddingVertical: 14, gap: 2 },
});
