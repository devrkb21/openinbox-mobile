// Wraps every admin screen: shows it only to a phone allowed to manage the server, and explains
// how to get there otherwise.
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { Redirect } from 'expo-router';
import { useAccounts } from '@/accounts/AccountProvider';
import { useMe } from '@/accounts/useMe';
import { Disconnected } from './Disconnected';
import { Centered } from './ui';
import { useTheme } from '@/lib/theme';

export function AdminGate({ children }: { children: ReactNode }) {
  const t = useTheme();
  const { ready, api, disconnected } = useAccounts();
  const { canAdmin, isAdminRole, loading } = useMe();
  if (ready && !api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;
  if (!ready || loading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (!canAdmin) {
    return (
      <Centered>
        <Text style={[styles.title, { color: t.text }]}>No admin access on this phone</Text>
        <Text style={[styles.text, { color: t.muted }]}>
          {isAdminRole
            ? 'This phone was connected without admin access. To add it, remove the account here, connect again, and tick Admin access when you allow the phone in OpenInbox.'
            : 'Only admins can manage this OpenInbox.'}
        </Text>
      </Centered>
    );
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  text: { fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 420 },
});
