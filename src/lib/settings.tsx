// The app's own settings, kept on this phone. Nothing secret, so plain AsyncStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SwipeChoice } from './thread-list';

export interface Settings {
  // 'system' follows the phone's light or dark mode.
  theme: 'system' | 'light' | 'dark';
  // Remote images can tell the sender when mail is opened: 'ask' shows a button for each message.
  images: 'ask' | 'always';
  // New-mail alerts on this phone.
  notifications: boolean;
  // The app asked for notifications once, right after the first account was connected.
  notificationsAsked: boolean;
  // The newer app version whose notice was put away.
  dismissedUpdate: string | null;
  // What swiping a conversation to the right and to the left does.
  swipeRight: SwipeChoice;
  swipeLeft: SwipeChoice;
}

export const DEFAULT_SETTINGS: Settings = { theme: 'system', images: 'ask', notifications: false, notificationsAsked: false, dismissedUpdate: null, swipeRight: 'archive', swipeLeft: 'trash' };
const KEY = 'openinbox.settings';

interface SettingsState {
  settings: Settings;
  // The stored settings were read; before that, `settings` holds the defaults.
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
}

const Ctx = createContext<SettingsState>({ settings: DEFAULT_SETTINGS, loaded: false, update: () => undefined });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  // Nothing is saved until the stored settings were read, so the defaults can't overwrite them.
  const loaded = useRef(false);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setSettings({ ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) });
      })
      .catch(() => undefined)
      .finally(() => {
        loaded.current = true;
        setIsLoaded(true);
      });
  }, []);

  useEffect(() => {
    if (loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(settings)).catch(() => undefined);
  }, [settings]);

  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);
  const value = useMemo(() => ({ settings, loaded: isLoaded, update }), [settings, isLoaded, update]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
