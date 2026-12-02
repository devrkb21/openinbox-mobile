import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { focusManager, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError } from '@/api/client';
import { AccountProvider } from '@/accounts/AccountProvider';
import { PushSync } from '@/components/PushSync';
import { ToastProvider } from '@/components/Toast';
import { SettingsProvider } from '@/lib/settings';
import { useTheme } from '@/lib/theme';

const DAY = 24 * 60 * 60 * 1000;

// The mail last seen is kept on the phone, so the app opens on it at once, also offline, and
// then catches up. Only the lists, conversations and mailboxes; never search results. Switching
// or removing an account clears it (AccountProvider).
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'openinbox.cache', throttleTime: 2000 });
const KEPT = new Set(['threads', 'thread', 'mailboxes']);

// The splash screen stays until the fonts are in, so text never jumps from one font to another.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded, fontError]);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: DAY,
            // Don't retry what retrying can't fix (a revoked key, a missing thread).
            retry: (count, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) && count < 2,
          },
        },
      }),
  );
  // Coming back to the app counts as focus: what's stale is fetched again, as a browser tab does.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => sub.remove();
  }, []);
  // A browser draws its own focus box around a field; the app's fields show focus themselves.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const style = document.createElement('style');
    style.textContent = 'input:focus, textarea:focus { outline: none; }';
    document.head.appendChild(style);
    return () => style.remove();
  }, []);
  // A font that failed to load falls back to the system's; the app still opens.
  if (!fontsLoaded && !fontError) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <PersistQueryClientProvider
            client={client}
            persistOptions={{
              persister,
              maxAge: DAY,
              buster: '1',
              dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === 'success' && KEPT.has(String(q.queryKey[0])) },
            }}
          >
            <AccountProvider>
              <ToastProvider>
                <PushSync />
                <AppStack />
              </ToastProvider>
            </AccountProvider>
          </PersistQueryClientProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function AppStack() {
  const t = useTheme();
  // Every screen draws its own bar (ui/AppBar), so it can change with the screen.
  return (
    <>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="welcome" options={{ animation: 'fade' }} />
        <Stack.Screen name="compose" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
    </>
  );
}
