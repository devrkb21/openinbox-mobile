// Shown in place of mail once the server stops accepting this phone's key: someone clicked
// Disconnect under Settings → Devices in OpenInbox, or the API key was deleted.
import { View } from 'react-native';
import { router } from 'expo-router';
import { Unplug } from 'lucide-react-native';
import { useAccounts } from '@/accounts/AccountProvider';
import { useTheme } from '@/lib/theme';
import { AppBar, Button, EmptyState, space } from '@/ui';

export function Disconnected() {
  const t = useTheme();
  const { active, accounts, remove } = useAccounts();
  const others = accounts.filter((a) => a.id !== active?.id);
  const host = active?.server.replace(/^https?:\/\//, '') ?? 'the server';
  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <AppBar back="none" />
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <EmptyState
          icon={Unplug}
          tone="danger"
          title="This phone was disconnected"
          text={`${active?.email ?? 'Your account'} on ${host} no longer accepts this phone. It was disconnected in OpenInbox, under Settings → Devices.`}
          action={
            <View style={{ gap: space.sm }}>
              <Button
                title="Connect again"
                onPress={async () => {
                  if (active) await remove(active.id);
                  router.replace('/welcome');
                }}
              />
              {others.length > 0 && <Button title="Use another account" kind="secondary" onPress={() => router.push('/accounts')} />}
            </View>
          }
        />
      </View>
    </View>
  );
}
