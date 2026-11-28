// Adding a user, as the web app's "Add a user" dialog: a name, a role, and either a new inbox
// (their inbox and their sign-in) or a sign-in email, plus access to existing inboxes. The server
// makes a temporary password, shown here once to pass on (POST /users).
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router, Stack, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { createUser, listDomains, listMailboxes, peopleKeys, refreshPeople, type AdminDomain } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Section } from '@/components/Rows';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { Button, Chip, ErrorText, Field } from '@/components/ui';
import { errorText, firstName, newUserBody, signInDetails, suggestLocalPart, type NewUserMode } from '@/lib/admin-people';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

export default function NewUserScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Add a user' }} />
      <AdminGate>
        <NewUser />
      </AdminGate>
    </>
  );
}

function NewUser() {
  const t = useTheme();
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
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={[styles.intro, { color: t.muted }]}>They get a temporary password and choose their own on first sign-in.</Text>
        <Field label="Name" value={name} onChangeText={setName} autoFocus autoCapitalize="words" returnKeyType="next" />

        <View style={styles.field}>
          <Text style={[styles.label, { color: t.text }]}>Role</Text>
          <View style={styles.chips}>
            <Chip label="Member" active={role === 'member'} onPress={() => setRole('member')} />
            <Chip label="Admin" active={role === 'admin'} onPress={() => setRole('admin')} />
          </View>
          <Text style={[styles.hint, { color: t.muted }]}>{role === 'admin' ? 'Admins manage domains, providers, inboxes and users.' : 'Members use their inboxes and nothing else.'}</Text>
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: t.text }]}>Sign-in</Text>
          <View style={styles.chips}>
            <Chip label="Create a new inbox" active={mode === 'new'} onPress={() => setMode('new')} />
            <Chip label="Sign-in email only" active={mode === 'existing'} onPress={() => setMode('existing')} />
          </View>
          <Text style={[styles.hint, { color: t.muted }]}>
            {mode === 'new' ? 'This becomes their inbox and their sign-in.' : 'Any address; give them access to shared inboxes below.'}
          </Text>
        </View>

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
                <Pressable
                  key={m.id}
                  accessibilityRole="switch"
                  accessibilityLabel={m.address}
                  accessibilityState={{ checked: on }}
                  onPress={() => toggle(!on)}
                  style={[styles.toggleRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text numberOfLines={1} style={{ color: t.text, fontSize: 15 }}>
                      {m.address}
                    </Text>
                    <Text numberOfLines={1} style={{ color: t.muted, fontSize: 13 }}>
                      {m.displayName || (m.kind === 'shared' ? 'Shared inbox' : 'Personal')}
                    </Text>
                  </View>
                  <Switch value={on} onValueChange={toggle} trackColor={{ true: t.primary }} />
                </Pressable>
              );
            })}
          </Section>
        )}

        <ErrorText>{error}</ErrorText>
        <Button title="Add user" onPress={() => void submit()} loading={busy} disabled={!ready} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// The temporary password, shown once: the server keeps only its hash.
function Created({ server, name, email, password }: { server: string; name: string; email: string; password: string }) {
  const t = useTheme();
  const toast = useToast();
  const details = signInDetails(server, email, password);
  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    haptics.tap();
    toast.show('Copied');
  };
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.page}>
      <View style={{ gap: 6 }}>
        <Text style={[styles.title, { color: t.text }]}>Share these sign-in details</Text>
        <Text style={[styles.intro, { color: t.muted }]}>Send them to {firstName(name)} privately. The password works once; they&apos;ll choose a new one.</Text>
      </View>
      <Section>
        {details.rows.map(([label, value], i) => {
          const secret = label === 'Password';
          return (
            <View key={label} style={[styles.detailRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: t.faint, fontSize: 12.5 }}>{label}</Text>
                <Text selectable style={{ color: t.text, fontSize: 15, fontFamily: secret ? MONO : undefined }}>
                  {value}
                </Text>
              </View>
              {secret && (
                <Pressable accessibilityRole="button" accessibilityLabel="Copy the password" hitSlop={10} onPress={() => void copy(value)}>
                  <Text style={{ color: t.primary, fontSize: 15, fontWeight: '600' }}>Copy</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </Section>
      <Button title="Copy all" kind="secondary" onPress={() => void copy(details.text)} />
      <Button title="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin/users' as Href))} />
    </ScrollView>
  );
}

// A new address: its local part typed, its domain picked from the connected ones.
function AddressInput({
  label,
  hint,
  local,
  onLocal,
  domain,
  domains,
  onDomain,
  placeholder,
}: {
  label: string;
  hint?: string;
  local: string;
  onLocal: (v: string) => void;
  domain: AdminDomain | undefined;
  domains: AdminDomain[];
  onDomain: (id: number) => void;
  placeholder?: string;
}) {
  const t = useTheme();
  const [picking, setPicking] = useState(false);
  const many = domains.length > 1;
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: t.text }]}>{label}</Text>
      <View style={[styles.address, { backgroundColor: t.surface, borderColor: t.border }]}>
        <TextInput
          accessibilityLabel={label}
          value={local}
          onChangeText={(v) => onLocal(v.trim())}
          placeholder={placeholder}
          placeholderTextColor={t.faint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          style={[styles.local, { color: t.text }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={domain ? `Domain ${domain.name}` : 'Domain'}
          accessibilityHint={many ? 'Choose another domain' : undefined}
          disabled={!many}
          onPress={() => setPicking(true)}
          style={[styles.domain, { backgroundColor: t.surface2, borderLeftColor: t.border }]}
        >
          <Text numberOfLines={1} style={{ color: t.muted, fontSize: 15 }}>
            @{domain?.name ?? '…'}
            {many ? '  ▾' : ''}
          </Text>
        </Pressable>
      </View>
      {hint ? <Text style={[styles.hint, { color: t.muted }]}>{hint}</Text> : null}
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Domain" options={domains.map((d) => ({ label: `@${d.name}`, onPress: () => onDomain(d.id) }))} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 18, maxWidth: 640, width: '100%', alignSelf: 'center' },
  intro: { fontSize: 14, lineHeight: 20 },
  title: { fontSize: 20, fontWeight: '700' },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  address: { flexDirection: 'row', minHeight: 46, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  local: { flex: 1, paddingHorizontal: 12, fontSize: 15 },
  domain: { maxWidth: '55%', paddingHorizontal: 12, justifyContent: 'center', borderLeftWidth: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 52 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
});
