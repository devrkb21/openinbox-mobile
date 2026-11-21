// How this phone introduces itself when it connects: OpenInbox shows "<name> wants to connect",
// and lists it under Settings → Devices by that name.
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import type { ThisDevice } from '@/api/pairing';
import { describeDevice } from './device-name';

export function thisDevice(): ThisDevice {
  const os = Platform.OS;
  const platform = os === 'android' || os === 'ios' || os === 'web' ? os : 'other';
  const name = describeDevice({ os, brand: Device.brand, manufacturer: Device.manufacturer, modelName: Device.modelName, osName: Device.osName });
  return { name: name.slice(0, 60), platform };
}
