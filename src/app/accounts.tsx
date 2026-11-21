// The accounts on this phone: switch, add another, or remove one. Removing an account also
// disconnects this phone in OpenInbox, so it leaves Settings → Devices there.
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Account } from '@/accounts/accounts';
import { useAccounts } from '@/accounts/AccountProvider';
import { Button } from '@/components/ui';
import { confirm, inform } from '@/lib/confirm';
import { useTheme } from '@/lib/theme';

const hostOf = (a: Account) => a.server.replace(/^https?:\/\//, '');

export default function Accounts() {
  const { accounts, active, switchTo, remove, removeAndDisconnect } = useAccounts();
  const t = useTheme();
  const [busy, setBusy] = useState<string | null>(null);

  const removeAccount = async (a: Account) => {
    const ok = await confirm(
      'Remove this account?',
      `${a.email} is removed from this phone, and the phone is disconnected in OpenInbox on ${hostOf(a)}. You can connect again at any time.`,
      'Remove',
      true,
    );
    if (!ok) return;
    setBusy(a.id);
    try {
      const outcome = await removeAndDisconnect(a.id);
      if (outcome === 'api_key') {
        inform('Removed from this phone', 'This account was connected with an API key, which still works. Delete it in OpenInbox under Settings → API keys if you no longer need it.');
      }
      router.replace('/');
    } catch {
      const phoneOnly = await confirm(
        `Can't reach ${hostOf(a)}`,
        'The account can be removed from this phone only. The phone then stays listed in OpenInbox under Settings → Devices until you remove it there.',
        'Remove from phone only',
        true,
      );
      if (phoneOnly) {
        await remove(a.id);
        router.replace('/');
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.page}>
      {accounts.map((a) => (
        <View key={a.id} style={[styles.card, { backgroundColor: t.surface, borderColor: a.id === active?.id ? t.primary : t.border }]}>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              await switchTo(a.id);
              router.replace('/inbox');
            }}
          >
            <Text style={[styles.name, { color: t.text }]}>{a.name || a.email}</Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>{a.email}</Text>
            <Text style={{ color: t.faint, fontSize: 12, marginTop: 2 }}>{hostOf(a)}</Text>
          </Pressable>
          {busy === a.id ? (
            <ActivityIndicator color={t.danger} style={{ alignSelf: 'flex-start' }} />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${a.email}`} onPress={() => void removeAccount(a)} hitSlop={8} disabled={!!busy}>
              <Text style={{ color: t.danger, fontSize: 13, fontWeight: '600' }}>Remove account</Text>
            </Pressable>
          )}
        </View>
      ))}
      <Button title="Add an account" kind="secondary" onPress={() => router.push('/welcome')} />
      <Button title="Settings" kind="secondary" onPress={() => router.push('/settings')} />
      <Text style={[styles.note, { color: t.faint }]}>Removing an account deletes it from this phone and disconnects the phone in OpenInbox.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  card: { borderWidth: 1.5, borderRadius: 12, padding: 14, gap: 10 },
  name: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
