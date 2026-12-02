// A list of choices sliding up from the bottom (More actions, Snooze until…, Send later…).
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { Icon, radius, shadow, space, Tap, Txt } from '@/ui';

export interface SheetOption {
  label: string;
  // A second line, such as the time a snooze ends.
  detail?: string;
  danger?: boolean;
  icon?: LucideIcon;
  onPress: () => void;
}

export function Sheet({ visible, onClose, title, options, children }: { visible: boolean; onClose: () => void; title?: string; options?: SheetOption[]; children?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: t.scrim }} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          { backgroundColor: t.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: space.sm, paddingBottom: space.md + insets.bottom, maxWidth: 640, width: '100%', alignSelf: 'center' },
          shadow(2),
        ]}
      >
        <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: t.surface3, alignSelf: 'center', marginBottom: space.sm }} />
        {title ? (
          <Txt variant="overline" color={t.faint} style={{ paddingHorizontal: space.xl, paddingVertical: space.sm }}>
            {title}
          </Txt>
        ) : null}
        <ScrollView style={{ maxHeight: 480 }}>
          {options?.map((o) => (
            <Tap
              key={o.label}
              accessibilityRole="button"
              accessibilityLabel={o.label}
              scale={1}
              highlight={t.surface2}
              onPress={() => {
                onClose();
                o.onPress();
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.xl, paddingVertical: 14, minHeight: 54 }}>
                {o.icon ? <Icon icon={o.icon} size={21} color={o.danger ? t.danger : t.muted} /> : null}
                <View style={{ flex: 1, gap: 1 }}>
                  <Txt variant="body" weight="medium" color={o.danger ? t.danger : t.text}>
                    {o.label}
                  </Txt>
                  {o.detail ? (
                    <Txt variant="caption" color={t.muted}>
                      {o.detail}
                    </Txt>
                  ) : null}
                </View>
              </View>
            </Tap>
          ))}
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}
