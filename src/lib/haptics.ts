// A light touch of the vibration motor when something happens (archive, star, send). Nothing on
// the web, and failures are ignored: it's a nicety.
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const native = Platform.OS !== 'web';

export const haptics = {
  tap: () => void (native && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)),
  select: () => void (native && Haptics.selectionAsync().catch(() => undefined)),
  success: () => void (native && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)),
  warning: () => void (native && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined)),
};
