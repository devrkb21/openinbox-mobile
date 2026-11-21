// How this phone introduces itself when it connects: OpenInbox shows "<name> wants to connect",
// and lists it under Settings → Devices by that name.
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import type { ThisDevice } from '@/api/pairing';

export function thisDevice(): ThisDevice {
  const os = Platform.OS;
  const platform = os === 'android' || os === 'ios' || os === 'web' ? os : 'other';
  const name = platform === 'web' ? (Device.osName ? `Browser on ${Device.osName}` : 'Web browser') : (Device.deviceName ?? Device.modelName ?? 'Phone');
  return { name: name.slice(0, 60), platform };
}
