// Adding a user, as the web app's "Add a user" dialog: a name, a role, and either a new inbox
// (their inbox and their sign-in) or a sign-in email, plus access to existing inboxes. The server
// makes a temporary password, shown here once to pass on (POST /users).
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Copy, Inbox, KeyRound, Users } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createUser, listDomains, listMailboxes, peopleKeys, refreshPeople } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Section } from '@/components/Rows';
import { useToast } from '@/components/Toast';
import { errorText, firstName, newUserBody, signInDetails, suggestLocalPart, type NewUserMode } from '@/lib/admin-people';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Button, Field, font, Icon, IconButton, radius, Segmented, space, Switch, Tap, Txt } from '@/ui';
import { AddressInput, Choice } from '../inboxes/new';

const ROLES: { value: 'member' | 'admin'; label: string }[] = [
  { value: 'member', label: 'Member' },
  { value: 'admin', label: 'Admin' },
];

const MODES: { value: NewUserMode; label: string }[] = [
  { value: 'new', label: 'Create a new inbox' },
  { value: 'existing', label: 'Sign-in email only' },
];

export default function NewUserScreen() {
  return (
    <AdminGate>
      <NewUser />
    </AdminGate>
  );
}

function NewUser() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { api, active } = useAccounts();
  const domains = useQuery({ queryKey: peopleKeys.domains(active?.id), queryFn: () => listDomains(api!), enabled: !!api });
  const mailboxes = useQuery({ queryKey: peopleKeys.mailboxes(active?.id), queryFn: () => listMailboxes(api!), enabled: !!api });
  const [name, setName] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [mode, setMode] = useState<NewUserMode>('new');
  const [localPart, setLocalPart] = useState('');
  const [domainId, setDomainId] = useState<number | null>(null);
  const [email, setEmail] = useState('');
  const [shared, setShared] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);

  const domainList = domains.data ?? [];
  const domain = domainList.find((d) => d.id === domainId) ?? domainList[0];
  const suggested = suggestLocalPart(name);
  const noDomains = domains.isSuccess && !domainList.length;
  const ready = !!name.trim() && (mode === 'new' ? !!domain && !!(localPart || suggested) : !!email.trim());

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await createUser(api!, newUserBody({ name, role, mode, localPart, domainId: domain?.id ?? null, email, mailboxIds: shared }));
      haptics.success();
      void refreshPeople(qc, active?.id);
      setCreated({ name: name.trim(), email: r.email, password: r.password });
    } catch (e) {
      haptics.warning();
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (created && active) return <Created server={active.server} {...created} />;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title="Add a user" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]} keyboardShouldPersistTaps="handled">
          <Txt variant="callout" color={t.muted} style={styles.intro}>
            They get a temporary password and choose their own on first sign-in.
          </Txt>
          <Field label="Name" value={name} onChangeText={setName} autoFocus autoCapitalize="words" returnKeyType="next" />

          <Choice label="Role" hint={role === 'admin' ? 'Admins manage domains, providers, inboxes and users.' : 'Members use their inboxes and nothing else.'}>
            <Segmented value={role} options={ROLES} onChange={setRole} />
          </Choice>

          <Choice label="Sign-in" hint={mode === 'new' ? 'This becomes their inbox and their sign-in.' : 'Any address; give them access to shared inboxes below.'}>
            <Segmented value={mode} options={MODES} onChange={setMode} />
          </Choice>

          {mode === 'new' ? (
            <AddressInput
              label="Their address"
              hint={noDomains ? 'Add a domain first, then create inboxes on it.' : undefined}
              local={localPart}
              onLocal={setLocalPart}
              domain={domain}
              domains={domainList}
              onDomain={setDomainId}
              placeholder={suggested || 'jane'}
            />
          ) : (
            <Field label="Sign-in email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
          )}

          {!!mailboxes.data?.length && (
            <Section title="Also give access to">
              {mailboxes.data.map((m, i) => {
                const on = shared.includes(m.id);
                const toggle = (v: boolean) => {
                  haptics.select();
                  setShared((s) => (v ? [...s, m.id] : s.filter((x) => x !== m.id)));
                };
                return (
                  <View key={m.id}>
                    {i > 0 ? <View style={[styles.line, { backgroundColor: t.border }]} /> : null}
                    <Tap accessibilityRole="switch" accessibilityLabel={m.address} accessibilityState={{ checked: on }} onPress={() => toggle(!on)} scale={1} highlight={t.surface2}>
                      <View style={styles.toggleRow}>
                        <View style={[styles.tile, { backgroundColor: t.surface2 }]}>
                          <Icon icon={m.kind === 'shared' ? Users : Inbox} size={17} color={t.primary} />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Txt variant="body" weight="medium" numberOfLines={1}>
                            {m.address}
                          </Txt>
                          <Txt variant="caption" color={t.muted} numberOfLines={1}>
                            {m.displayName || (m.kind === 'shared' ? 'Shared inbox' : 'Personal')}
                          </Txt>
                        </View>
                        <Switch value={on} onChange={toggle} label={m.address} />
                      </View>
                    </Tap>
                  </View>
                );
              })}
            </Section>
          )}

          {error ? (
            <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
              {error}
            </Txt>
          ) : null}
          <Button title="Add user" onPress={() => void submit()} loading={busy} disabled={!ready} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// The temporary password, shown once: the server keeps only its hash.
function Created({ server, name, email, password }: { server: string; name: string; email: string; password: string }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const details = signInDetails(server, email, password);
  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    haptics.tap();
    toast.show('Copied');
  };
  const done = () => (router.canGoBack() ? router.back() : router.replace('/admin/users' as Href));
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title="Add a user" back="close" onBack={done} />
      <ScrollView contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}>
        <View style={styles.createdHead}>
          <View style={[styles.mark, { backgroundColor: t.primarySoft }]}>
            <Icon icon={KeyRound} size={26} color={t.primary} />
          </View>
          <Txt variant="title" align="center" accessibilityRole="header">
            Share these sign-in details
          </Txt>
          <Txt variant="callout" color={t.muted} align="center">
            Send them to {firstName(name)} privately. The password works once; they&apos;ll choose a new one.
          </Txt>
        </View>
        <SignInCard rows={details.rows} onCopy={(text) => void copy(text)} />
        <View style={{ gap: space.md }}>
          <Button title="Copy all" kind="secondary" icon={Copy} onPress={() => void copy(details.text)} />
          <Button title="Done" onPress={done} />
        </View>
      </ScrollView>
    </View>
  );
}

// Where to sign in, the email and the temporary password, in a card. Also shown after a password
// reset (users/[id]).
export function SignInCard({ rows, onCopy }: { rows: [string, string][]; onCopy: (text: string) => void }) {
  const t = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.borderStrong }]}>
      {rows.map(([label, value], i) => (
        <View key={label} style={[styles.cardRow, i > 0 && { borderTopWidth: 1, borderTopColor: t.border }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="caption" color={t.faint}>
              {label}
            </Txt>
            <Txt selectable variant="body" style={styles.mono}>
              {value}
            </Txt>
          </View>
          {label === 'Password' ? (
            <View style={styles.copy}>
              <IconButton icon={Copy} label="Copy the password" size={20} color={t.primary} onPress={() => onCopy(value)} />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 640, width: '100%', alignSelf: 'center' },
  intro: { paddingHorizontal: space.xs },
  line: { height: 1, marginLeft: space.lg + 32 + space.md },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 11, minHeight: 54 },
  tile: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  createdHead: { alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.lg },
  mark: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  card: { borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: 60 },
  copy: { marginRight: -space.sm },
  mono: { fontFamily: font.mono, letterSpacing: 0 },
});
