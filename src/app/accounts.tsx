// The accounts on this phone: switch, add another, or remove one. Removing an account also
// disconnects this phone in OpenInbox, so it leaves Settings → Devices there.
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Check, Plus, Trash2, UserRound } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Account } from '@/accounts/accounts';
import { useAccounts } from '@/accounts/AccountProvider';
import { Row, Section } from '@/components/Rows';
import { confirm, inform } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Avatar, Button, EmptyState, HIT, Icon, IconButton, space, Tap, Txt } from '@/ui';

const AVATAR = 44;

const hostOf = (a: Account) => a.server.replace(/^https?:\/\//, '');

function AccountRow({ account, current, busy, locked, first, onUse, onRemove }: { account: Account; current: boolean; busy: boolean; locked: boolean; first: boolean; onUse: () => void; onRemove: () => void }) {
  const t = useTheme();
  const name = account.name || account.email;
  return (
    <View>
      {first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: space.lg + AVATAR + space.md }} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: space.xs }}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${hostOf(account)}${current ? ', in use' : ''}`}
          accessibilityHint="Opens this account's mail"
          accessibilityState={{ selected: current }}
          onPress={onUse}
          disabled={locked}
          scale={1}
          highlight={t.surface2}
          style={{ flex: 1 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.md, minHeight: 72 }}>
            <Avatar person={{ name: account.name, email: account.email }} size={AVATAR} />
            <View style={{ flex: 1, gap: 1 }}>
              <Txt variant="body" weight="semibold" numberOfLines={1}>
                {name}
              </Txt>
              {account.name ? (
                <Txt variant="callout" color={t.muted} numberOfLines={1}>
                  {account.email}
                </Txt>
              ) : null}
              <Txt variant="caption" color={t.faint} numberOfLines={1}>
                {hostOf(account)}
              </Txt>
            </View>
            {current ? <Icon icon={Check} size={20} color={t.primary} strokeWidth={2.25} /> : null}
          </View>
        </Tap>
        {busy ? (
          <View accessibilityLabel="Removing" style={{ width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={t.muted} />
          </View>
        ) : (
          <IconButton icon={Trash2} label={`Remove ${account.email}`} color={t.muted} size={20} onPress={onRemove} disabled={locked} />
        )}
      </View>
    </View>
  );
}

export default function Accounts() {
  const { accounts, active, switchTo, remove, removeAndDisconnect } = useAccounts();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<string | null>(null);

  const use = async (a: Account) => {
    haptics.select();
    await switchTo(a.id);
    router.replace('/inbox');
  };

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
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title="Accounts" border />
      {accounts.length === 0 ? (
        <View style={{ flex: 1, justifyContent: 'center', paddingBottom: insets.bottom + space.xxxl }}>
          <EmptyState icon={UserRound} title="No accounts on this phone" text="Connect this phone to your OpenInbox to read and send mail here." action={<Button title="Add account" icon={Plus} onPress={() => router.push('/welcome')} />} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl, gap: space.xl, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
          <Section title="On this phone" note="Removing an account deletes it from this phone and disconnects the phone in OpenInbox.">
            {accounts.map((a, i) => (
              <AccountRow
                key={a.id}
                account={a}
                current={a.id === active?.id}
                busy={busy === a.id}
                locked={!!busy}
                first={i === 0}
                onUse={() => void use(a)}
                onRemove={() => void removeAccount(a)}
              />
            ))}
          </Section>
          <Section>
            <Row first icon={Plus} label="Add account" detail="Another address, or another OpenInbox" onPress={() => router.push('/welcome')} />
          </Section>
        </ScrollView>
      )}
    </View>
  );
}
