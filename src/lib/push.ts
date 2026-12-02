// New-mail alerts. The phone gets a push token from Expo's push service and gives it to each
// OpenInbox server it's connected to (POST /api/v1/device/push); the server then sends an alert
// that says only "New mail" and the address, never what the mail is.
//
// The notifications library is loaded only where alerts can work: not in a browser, a simulator,
// or Expo Go (which has no push on Android).
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';

export const CHANNEL = 'mail';

export function pushSupported(): boolean {
  return Platform.OS !== 'web' && Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

const load = () => import('expo-notifications');

export type PushPermission = 'granted' | 'denied' | 'undetermined';

export async function pushPermission(): Promise<PushPermission> {
  if (!pushSupported()) return 'denied';
  const N = await load();
  return (await N.getPermissionsAsync()).status;
}

// Asks for permission if needed and returns the phone's Expo push token. Throws with a message for
// the person when alerts can't be turned on.
export async function getPushToken(): Promise<string> {
  if (!pushSupported()) throw new Error("Notifications aren't available in this build of the app.");
  const N = await load();
  if (Platform.OS === 'android') {
    // Android shows alerts through a channel, which is also where the person tunes sound and
    // vibration in the system settings.
    await N.setNotificationChannelAsync(CHANNEL, { name: 'New mail', importance: N.AndroidImportance.HIGH, lightColor: '#4f46e5' });
  }
  let { status } = await N.getPermissionsAsync();
  if (status !== 'granted') status = (await N.requestPermissionsAsync()).status;
  if (status !== 'granted') throw new Error("Notifications are turned off for OpenInbox in the phone's settings.");
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error("This build of the app isn't set up for notifications.");
  return (await N.getExpoPushTokenAsync({ projectId })).data;
}

// How an alert shows while the app is open: a banner, no sound (the list refreshes itself).
export async function showAlertsInApp(): Promise<void> {
  if (!pushSupported()) return;
  const N = await load();
  N.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

interface Subscription {
  remove: () => void;
}

// Calls `onOpen` with an alert's data when one is tapped, including the one that opened the app,
// and `onArrive` when one arrives while the app is open.
export async function listenForAlerts(onOpen: (data: Record<string, unknown>) => void, onArrive: () => void): Promise<Subscription> {
  if (!pushSupported()) return { remove: () => undefined };
  const N = await load();
  const first = N.getLastNotificationResponse();
  if (first) {
    onOpen(first.notification.request.content.data ?? {});
    N.clearLastNotificationResponse();
  }
  const opened = N.addNotificationResponseReceivedListener((r) => onOpen(r.notification.request.content.data ?? {}));
  const arrived = N.addNotificationReceivedListener(onArrive);
  return {
    remove: () => {
      opened.remove();
      arrived.remove();
    },
  };
}
