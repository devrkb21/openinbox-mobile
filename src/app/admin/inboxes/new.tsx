// A new inbox, as the web app's "New inbox" dialog: an address on a connected domain, a display
// name, personal or shared, and who can read it (POST /mailboxes).
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createMailbox, listDomains, listUsers, peopleKeys, refreshPeople, type AdminDomain, type MemberInput } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Badge, Row, Section } from '@/components/Rows';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { Button, Chip, ErrorText, Field } from '@/components/ui';
import { accessChoices, accessOf, errorText, withAccess } from '@/lib/admin-people';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';

const KIND_HINTS = {
  personal: 'One person reads and replies.',
  shared: 'Shared inboxes add assignment and internal notes for teams.',
};

export default function NewInboxScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'New inbox' }} />
      <AdminGate>
        <NewInbox />
      </AdminGate>
    </>
  );
}

function NewInbox() {
  const t = useTheme();
  const qc = useQueryClient();
  const toast = useToast();
  const { api, active } = useAccounts();
  const domains = useQuery({ queryKey: peopleKeys.domains(active?.id), queryFn: () => listDomains(api!), enabled: !!api });
  const users = useQuery({ queryKey: peopleKeys.users(active?.id), queryFn: () => listUsers(api!), enabled: !!api });
  const [localPart, setLocalPart] = useState('');
  const [domainId, setDomainId] = useState<number | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [kind, setKind] = useState<'personal' | 'shared'>('shared');
  const [members, setMembers] = useState<MemberInput[]>([]);
  // The person whose access the sheet changes; kept while it slides away.
  const [picked, setPicked] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const domainList = domains.data ?? [];
  const domain = domainList.find((d) => d.id === domainId) ?? domainList[0];
  const noDomains = domains.isSuccess && !domainList.length;
  const pickedUser = users.data?.find((u) => u.id === picked);

  const submit = async () => {
    if (!domain) return;
    setBusy(true);
    setError('');
    try {
      await createMailbox(api!, { localPart: localPart.trim(), domainId: domain.id, displayName: displayName.trim(), kind, members });
      haptics.success();
      toast.show('Inbox created');
      void refreshPeople(qc, active?.id);
      if (router.canGoBack()) router.back();
      else router.replace('/admin/inboxes' as Href);
    } catch (e) {
      haptics.warning();
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={[styles.intro, { color: t.muted }]}>
          An address that receives mail, with its own folders and labels. For a person, add a user instead: that creates their inbox.
        </Text>
        <AddressInput
          label="Address"
          hint={noDomains ? 'Add a domain first, then create inboxes on it.' : undefined}
          local={localPart}
          onLocal={setLocalPart}
          domain={domain}
          domains={domainList}
          onDomain={setDomainId}
          placeholder="support"
        />
        <Field label="Display name" value={displayName} onChangeText={setDisplayName} placeholder="Acme Support" hint="The sender name on mail sent from this inbox." />
        <View style={styles.field}>
          <Text style={[styles.label, { color: t.text }]}>Type</Text>
          <View style={styles.chips}>
            <Chip label="Personal" active={kind === 'personal'} onPress={() => setKind('personal')} />
            <Chip label="Shared" active={kind === 'shared'} onPress={() => setKind('shared')} />
          </View>
          <Text style={[styles.hint, { color: t.muted }]}>{KIND_HINTS[kind]}</Text>
        </View>

        <Section title="Members" note='Members can read this inbox. Choose "Read only" for people who should not send from it.'>
          {users.isLoading ? (
            <Row first label="Loading people…" />
          ) : users.error && !users.data ? (
            <Row first label={errorText(users.error)} />
          ) : (
            (users.data ?? []).map((u, i) => {
              const access = accessOf(members, u.id);
              return (
                <Row
                  key={u.id}
                  first={i === 0}
                  label={u.name || u.email}
                  detail={u.name ? u.email : undefined}
                  right={access === 'none' ? undefined : <Badge label={access === 'send' ? 'Read and send' : 'Read only'} tone={access === 'send' ? 'good' : 'neutral'} />}
                  onPress={() => {
                    setPicked(u.id);
                    setSheetOpen(true);
                  }}
                />
              );
            })
          )}
        </Section>

        <ErrorText>{error}</ErrorText>
        <Button title="Create inbox" onPress={() => void submit()} loading={busy} disabled={!localPart.trim() || !domain} />
      </ScrollView>
      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={pickedUser ? pickedUser.name || pickedUser.email : undefined}
        options={
          pickedUser
            ? accessChoices(accessOf(members, pickedUser.id)).map((c) => ({
                label: c.label,
                detail: c.detail,
                danger: c.danger,
                onPress: () => {
                  haptics.select();
                  setMembers((list) => withAccess(list, pickedUser.id, c.access));
                },
              }))
            : undefined
        }
      />
    </KeyboardAvoidingView>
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
          autoFocus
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
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  address: { flexDirection: 'row', minHeight: 46, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  local: { flex: 1, paddingHorizontal: 12, fontSize: 15 },
  domain: { maxWidth: '55%', paddingHorizontal: 12, justifyContent: 'center', borderLeftWidth: 1 },
});
