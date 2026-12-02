// A short message at the bottom of the screen, with an optional action such as Undo:
//   const toast = useToast(); toast.show('Archived', { label: 'Undo', onPress: undo });
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { radius, shadow, Txt } from '@/ui';

interface ToastAction {
  label: string;
  onPress: () => void;
}
interface Toast {
  id: number;
  message: string;
  action?: ToastAction;
}
interface ToastApi {
  show: (message: string, action?: ToastAction) => void;
}

const Ctx = createContext<ToastApi>({ show: () => undefined });
const DURATION = 4500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const next = useRef(1);
  const show = useCallback((message: string, action?: ToastAction) => setToast({ id: next.current++, message, action }), []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <Ctx.Provider value={api}>
      {children}
      {toast && <ToastView key={toast.id} toast={toast} onDone={() => setToast((t) => (t?.id === toast.id ? null : t))} />}
    </Ctx.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const timer = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(onDone), DURATION);
    return () => clearTimeout(timer);
  }, [opacity, onDone]);
  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrap, { bottom: 16 + insets.bottom, opacity }]}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.toast, { backgroundColor: t.inverse }, shadow(2)]}>
        <Txt variant="callout" weight="medium" color={t.inverseText} numberOfLines={2} style={{ flex: 1 }}>
          {toast.message}
        </Txt>
        {toast.action && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={toast.action.label}
            hitSlop={12}
            onPress={() => {
              toast.action!.onPress();
              onDone();
            }}
          >
            <Txt variant="callout" weight="bold" color="#a5b4fc">
              {toast.action.label}
            </Txt>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

export const useToast = () => useContext(Ctx);

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, paddingVertical: 14, borderRadius: radius.md, maxWidth: 560, width: '100%' },
});
