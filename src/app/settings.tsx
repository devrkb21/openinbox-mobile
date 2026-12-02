// Settings: how the app looks, new-mail alerts, images in mail, the mail kept on this phone, and
// about the app.
import { useState, type ReactNode } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bell, Bug, Code, HardDrive, Image as ImageIcon, Info, Lock, Shield, SunMoon, Users } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccounts } from '@/accounts/AccountProvider';
import { syncPushToken } from '@/accounts/push-sync';
import { useMe } from '@/accounts/useMe';
import { Row, Section } from '@/components/Rows';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { confirm, inform } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { getPushToken, pushSupported } from '@/lib/push';
import { useSettings, type Settings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { SWIPE_CHOICES, type SwipeChoice } from '@/lib/thread-list';
import { AppBar, Segmented, space, Switch, Txt } from '@/ui';

const swipeLabel = (choice: SwipeChoice) => SWIPE_CHOICES.find((c) => c.value === choice)?.label ?? 'Nothing';

const SOURCE = 'https://github.com/devrkb21/openinbox-mobile';
const PRIVACY = `${SOURCE}/blob/main/PRIVACY.md`;

const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];
const IMAGES: { value: Settings['images']; label: string }[] = [
  { value: 'ask', label: 'Ask' },
  { value: 'always', label: 'Always' },
];

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

// A choice of a few, under the row that names it.
function Choice({ children }: { children: ReactNode }) {
  return <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>{children}</View>;
}

export default function SettingsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const toast = useToast();
  const [swipe, setSwipe] = useState<'swipeRight' | 'swipeLeft' | null>(null);
  const { settings, update } = useSettings();
  const { accounts, active } = useAccounts();
  const { canAdmin, isAdminRole } = useMe();
  // What the switch is on its way to while the phone and the servers are asked; null when settled.
  const [pushGoing, setPushGoing] = useState<boolean | null>(null);
  const canPush = pushSupported();

  const choose = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    haptics.select();
    update({ [key]: value } as Partial<Settings>);
  };

  // On: ask the phone for permission and a token first, so a refusal shows here and the switch
  // goes back to off. Off: take the token back from every server.
  const setNotifications = async (on: boolean) => {
    if (pushGoing !== null || on === settings.notifications) return;
    haptics.select();
    setPushGoing(on);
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
      setPushGoing(null);
    }
  };

  const clearCache = async () => {
    const ok = await confirm('Clear mail kept on this phone?', 'Your mail stays on your server. The app downloads it again when you open it.', 'Clear');
    if (!ok) return;
    qc.clear();
    await AsyncStorage.removeItem('openinbox.cache').catch(() => undefined);
    haptics.success();
    toast.show('Cleared');
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title="Settings" border />
      <Sheet
        visible={swipe !== null}
        onClose={() => setSwipe(null)}
        title={swipe === 'swipeLeft' ? 'Swipe left' : 'Swipe right'}
        options={SWIPE_CHOICES.map((c) => ({
          label: swipe && settings[swipe] === c.value ? `${c.label} (now)` : c.label,
          onPress: () => {
            if (swipe) choose(swipe, c.value);
          },
        }))}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxxl, gap: space.xl, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <Section title="Appearance">
          <Row first icon={SunMoon} label="Theme" />
          <Choice>
            <Segmented value={settings.theme} options={THEMES} onChange={(v) => choose('theme', v)} />
          </Choice>
        </Section>

        <Section
          title="Notifications"
          note={
            canPush
              ? 'An alert says only that mail arrived and for which address, never who sent it or what it says. Your server sends it through Expo and Google or Apple.'
              : "Notifications aren't available in this build of the app (a browser, a simulator or Expo Go)."
          }
        >
          <Row
            first
            icon={Bell}
            label="New mail"
            detail={pushGoing === null ? 'An alert when mail arrives' : pushGoing ? 'Turning on…' : 'Turning off…'}
            right={
              <Switch
                label="New mail notifications"
                value={pushGoing ?? settings.notifications}
                onChange={(on) => void setNotifications(on)}
                // Where alerts can't work there's nothing to turn on, only something to turn off.
                disabled={pushGoing !== null || (!canPush && !settings.notifications)}
              />
            }
          />
        </Section>

        <Section title="Swipe" note="What swiping a conversation in the list does. Archive moves it back to the inbox when it's already archived.">
          <Row first icon={ArrowRight} label="Swipe right" detail={swipeLabel(settings.swipeRight)} onPress={() => setSwipe('swipeRight')} />
          <Row icon={ArrowLeft} label="Swipe left" detail={swipeLabel(settings.swipeLeft)} onPress={() => setSwipe('swipeLeft')} />
        </Section>

        <Section title="Privacy" note="Images from the web can tell the sender when you open a message, and where you are. With Ask, each message shows a button to load them.">
          <Row first icon={ImageIcon} label="Images in mail" />
          <Choice>
            <Segmented value={settings.images} options={IMAGES} onChange={(v) => choose('images', v)} />
          </Choice>
        </Section>

        {canAdmin ? (
          <Section title="Administration" note="Manage users, inboxes and domains of this OpenInbox.">
            <Row first icon={Shield} label="Administration" detail="Overview, users, inboxes, domains, mail flow, activity" onPress={() => router.push('/admin')} />
          </Section>
        ) : isAdminRole ? (
          <Section title="Administration" note="You're an admin, but this phone was connected without admin access. Remove the account, connect again, and tick Admin access when you allow the phone.">
            <Row first icon={Shield} label="Administration" detail="Not allowed on this phone" onPress={() => router.push('/admin')} />
          </Section>
        ) : null}

        <Section title="Accounts">
          <Row
            first
            icon={Users}
            label={active ? active.email : 'Accounts'}
            detail={accounts.length > 1 ? `${accounts.length} accounts on this phone` : active?.server.replace(/^https?:\/\//, '')}
            onPress={() => router.push('/accounts')}
          />
        </Section>

        <Section title="Storage" note="The mail you last saw is kept on this phone for a day, so the app opens at once, also without a connection.">
          <Row first icon={HardDrive} label="Clear cached mail" onPress={() => void clearCache()} />
        </Section>

        <Section title="About">
          <Row
            first
            icon={Info}
            label="OpenInbox Mobile"
            right={
              <Txt variant="callout" color={t.muted}>
                Version {Constants.expoConfig?.version ?? 'unknown'}
              </Txt>
            }
          />
          <Row icon={Code} label="Source code" detail="Open source, MIT license" onPress={() => open(SOURCE)} />
          <Row icon={Bug} label="Report a problem" detail="Opens the project's issues on GitHub" onPress={() => open(`${SOURCE}/issues`)} />
          <Row icon={Lock} label="Privacy policy" onPress={() => open(PRIVACY)} />
        </Section>
      </ScrollView>
    </View>
  );
}
