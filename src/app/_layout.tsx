import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { AccountProvider } from '@/accounts/AccountProvider';
import { useTheme } from '@/lib/theme';

export default function RootLayout() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Don't retry what retrying can't fix (a revoked key, a missing thread).
            retry: (count, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) && count < 2,
          },
        },
      }),
  );
  const t = useTheme();
  // Coming back to the app counts as focus: what's stale is fetched again, as a browser tab does.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => sub.remove();
  }, []);
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <AccountProvider>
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
          </Stack>
        </AccountProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
