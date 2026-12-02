// Settings: how the app looks, images in mail, the mail kept on this phone, and about the app.
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { useAccounts } from '@/accounts/AccountProvider';
import { useMe } from '@/accounts/useMe';
import { useToast } from '@/components/Toast';
import { Chip } from '@/components/ui';
import { syncPushToken } from '@/accounts/push-sync';
import { confirm, inform } from '@/lib/confirm';
import { getPushToken, pushSupported } from '@/lib/push';
import { haptics } from '@/lib/haptics';
import { useSettings, type Settings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';

const SOURCE = 'https://github.com/devrkb21/openinbox-mobile';

export default function SettingsScreen() {
  const t = useTheme();
  const qc = useQueryClient();
  const toast = useToast();
  const { settings, update } = useSettings();
  const { accounts, active } = useAccounts();
  const { canAdmin, isAdminRole } = useMe();
  const [pushBusy, setPushBusy] = useState(false);

  const choose = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    haptics.select();
    update({ [key]: value } as Partial<Settings>);
  };

  // On: ask the phone for permission and a token first, so a refusal shows here and the switch
  // stays off. Off: take the token back from every server.
  const setNotifications = async (on: boolean) => {
    haptics.select();
    setPushBusy(true);
    try {
      if (!on) {
        update({ notifications: false });
        await syncPushToken(accounts, null);
        return;
      }
      const r = await syncPushToken(accounts, await getPushToken());
      update({ notifications: true });
      if (r.unsupported.length) {
        inform('Notifications are on', `Not for ${r.unsupported.map((a) => a.email).join(', ')}: that account was connected with an API key, or its OpenInbox is too old. Connect it by scanning a code to get alerts.`);
      } else if (r.failed.length) {
        toast.show(`Couldn't reach ${r.failed.map((a) => a.server.replace(/^https?:\/\//, '')).join(', ')}. It's tried again when the app opens.`);
      }
    } catch (e) {
      inform("Notifications can't be turned on", e instanceof Error ? e.message : String(e));
    } finally {
      setPushBusy(false);
    }
  };

  const clearCache = async () => {
    const ok = await confirm('Clear mail kept on this phone?', 'Your mail stays on your server. The app downloads it again when you open it.', 'Clear');
    if (!ok) return;
    qc.clear();
    await AsyncStorage.removeItem('openinbox.cache').catch(() => undefined);
    toast.show('Cleared');
  };

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.page}>
      <Section title="Appearance">
        <Row label="Theme">
          <View style={styles.chips}>
            <Chip label="System" active={settings.theme === 'system'} onPress={() => choose('theme', 'system')} />
            <Chip label="Light" active={settings.theme === 'light'} onPress={() => choose('theme', 'light')} />
            <Chip label="Dark" active={settings.theme === 'dark'} onPress={() => choose('theme', 'dark')} />
          </View>
        </Row>
      </Section>

      <Section
        title="Notifications"
        note={
          pushSupported()
            ? 'An alert says only that mail arrived and for which address, never who sent it or what it says. Your server sends it through Expo and Google or Apple.'
            : "Notifications aren't available in this build of the app (a browser, a simulator or Expo Go)."
        }
      >
        <Row label="New mail">
          <View style={styles.chips}>
            <Chip label="Off" active={!settings.notifications} onPress={() => !pushBusy && settings.notifications && void setNotifications(false)} />
            <Chip label={pushBusy ? 'Turning on…' : 'On'} active={settings.notifications} onPress={() => !pushBusy && !settings.notifications && void setNotifications(true)} />
          </View>
        </Row>
      </Section>

      <Section title="Privacy" note="Images from the web can tell the sender when you open a message, and where you are. With Ask, each message shows a button to load them.">
        <Row label="Images in mail">
          <View style={styles.chips}>
            <Chip label="Ask" active={settings.images === 'ask'} onPress={() => choose('images', 'ask')} />
            <Chip label="Always show" active={settings.images === 'always'} onPress={() => choose('images', 'always')} />
          </View>
        </Row>
      </Section>

      {canAdmin ? (
        <Section title="Administration" note="Manage users, inboxes and domains of this OpenInbox.">
          <Link label="Administration" detail="Overview, users, inboxes, domains, mail flow, activity" onPress={() => router.push('/admin')} />
        </Section>
      ) : isAdminRole ? (
        <Section title="Administration" note="You're an admin, but this phone was connected without admin access. Remove the account, connect again, and tick Admin access when you allow the phone.">
          <Link label="Administration" detail="Not allowed on this phone" onPress={() => router.push('/admin')} />
        </Section>
      ) : null}

      <Section title="Accounts">
        <Link
          label={active ? active.email : 'Accounts'}
          detail={accounts.length > 1 ? `${accounts.length} accounts on this phone` : active?.server.replace(/^https?:\/\//, '')}
          onPress={() => router.push('/accounts')}
        />
      </Section>

      <Section title="Storage" note="The mail you last saw is kept on this phone for a day, so the app opens at once, also without a connection.">
        <Link label="Clear mail kept on this phone" onPress={() => void clearCache()} />
      </Section>

      <Section title="About">
        <Link label="OpenInbox Mobile" detail={`Version ${Constants.expoConfig?.version ?? 'unknown'} · open source, MIT license`} onPress={() => Linking.openURL(SOURCE)} />
        <Link label="Report a problem" detail="Opens the project's issues on GitHub" onPress={() => Linking.openURL(`${SOURCE}/issues`)} />
      </Section>
    </ScrollView>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: t.muted }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>{children}</View>
      {note ? <Text style={[styles.note, { color: t.faint }]}>{note}</Text> : null}
    </View>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: t.text }]}>{label}</Text>
      {children}
    </View>
  );
}

function Link({ label, detail, onPress }: { label: string; detail?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[styles.label, { color: t.text }]}>{label}</Text>
      {detail ? <Text style={{ color: t.muted, fontSize: 13 }}>{detail}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, paddingHorizontal: 4 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  row: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  label: { fontSize: 15 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  note: { fontSize: 12.5, lineHeight: 17, paddingHorizontal: 4 },
});
