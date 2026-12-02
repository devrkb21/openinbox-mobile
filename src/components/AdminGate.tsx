// Wraps every admin screen: shows it only to a phone allowed to manage the server, and explains
// how to get there otherwise.
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { ShieldOff } from 'lucide-react-native';
import { useAccounts } from '@/accounts/AccountProvider';
import { useMe } from '@/accounts/useMe';
import { useTheme } from '@/lib/theme';
import { AppBar, EmptyState } from '@/ui';
import { Disconnected } from './Disconnected';

export function AdminGate({ children }: { children: ReactNode }) {
  const t = useTheme();
  const { ready, api, disconnected } = useAccounts();
  const { canAdmin, isAdminRole, loading } = useMe();
  if (ready && !api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;
  if (!ready || loading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Administration" />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={t.primary} />
        </View>
      </View>
    );
  }
  if (!canAdmin) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Administration" />
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState
            icon={ShieldOff}
            title="No admin access on this phone"
            text={
              isAdminRole
                ? 'This phone was connected without admin access. To add it, remove the account here, connect again, and turn on Admin access when you allow the phone in OpenInbox.'
                : 'Only admins can manage this OpenInbox.'
            }
          />
        </View>
      </View>
    );
  }
  return <>{children}</>;
}
