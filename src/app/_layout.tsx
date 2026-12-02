import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { Stack } from 'expo-router';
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

export default function RootLayout() {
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
  return (
    <>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.surface },
          headerTintColor: t.text,
          headerTitleStyle: { fontWeight: '600' },
          contentStyle: { backgroundColor: t.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="welcome" options={{ title: 'OpenInbox', headerShown: false }} />
        <Stack.Screen name="scan" options={{ title: 'Scan the code' }} />
        <Stack.Screen name="pair" options={{ title: 'Connect this phone' }} />
        <Stack.Screen name="connect" options={{ title: 'Connect with an API key' }} />
        <Stack.Screen name="inbox" options={{ title: 'Mail' }} />
        <Stack.Screen name="thread/[id]" options={{ title: '' }} />
        <Stack.Screen name="compose" options={{ title: 'New message', presentation: 'modal' }} />
        <Stack.Screen name="accounts" options={{ title: 'Accounts' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack>
    </>
  );
}
