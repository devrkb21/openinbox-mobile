// Shown in place of mail once the server stops accepting this phone's key: someone clicked
// Disconnect under Settings → Devices in OpenInbox, or the API key was deleted.
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { useAccounts } from '@/accounts/AccountProvider';
import { useTheme } from '@/lib/theme';
import { Button, Centered } from './ui';

export function Disconnected() {
  const t = useTheme();
  const { active, accounts, remove } = useAccounts();
  const others = accounts.filter((a) => a.id !== active?.id);
  const host = active?.server.replace(/^https:\/\//, '') ?? 'the server';
  return (
    <Centered>
      <Text style={[styles.title, { color: t.text }]}>This phone was disconnected</Text>
      <Text style={[styles.text, { color: t.muted }]}>
        {active?.email ?? 'Your account'} on {host} no longer accepts this phone. It was disconnected in OpenInbox, under Settings → Devices.
      </Text>
      <Button
        title="Connect again"
        style={styles.wide}
        onPress={async () => {
          if (active) await remove(active.id);
          router.replace('/welcome');
        }}
      />
      {others.length > 0 && <Button title="Use another account" kind="secondary" style={styles.wide} onPress={() => router.push('/accounts')} />}
    </Centered>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  text: { fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 420 },
  wide: { alignSelf: 'stretch', maxWidth: 360, width: '100%', marginHorizontal: 'auto' },
});
