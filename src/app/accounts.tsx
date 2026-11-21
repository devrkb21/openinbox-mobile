// The accounts on this phone: switch, add another, or remove one.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useAccounts } from '@/accounts/AccountProvider';
import { Button } from '@/components/ui';
import { useTheme } from '@/lib/theme';

export default function Accounts() {
  const { accounts, active, switchTo, remove } = useAccounts();
  const t = useTheme();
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
            <Text style={{ color: t.faint, fontSize: 12, marginTop: 2 }}>{a.server.replace(/^https?:\/\//, '')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              await remove(a.id);
              router.replace('/');
            }}
            hitSlop={8}
          >
            <Text style={{ color: t.danger, fontSize: 13, fontWeight: '600' }}>Remove from this phone</Text>
          </Pressable>
        </View>
      ))}
      <Button title="Add an account" kind="secondary" onPress={() => router.push('/welcome')} />
      <Text style={[styles.note, { color: t.faint }]}>Removing an account deletes its key from this phone. To revoke the key itself, delete it in OpenInbox under Settings → API keys.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  card: { borderWidth: 1.5, borderRadius: 12, padding: 14, gap: 10 },
  name: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
