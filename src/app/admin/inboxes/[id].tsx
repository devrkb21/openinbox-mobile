// One inbox: its display name and type, its aliases, who can read and send from it, and deleting
// it with all its mail. Mirrors the web app's inbox page.
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addAlias,
  deleteMailbox,
  listDomains,
  listMailboxes,
  listUsers,
  peopleKeys,
  refreshPeople,
  removeAlias,
  setMembers,
  updateMailbox,
  type AdminDomain,
  type AdminMailbox,
  type MailboxPatch,
} from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Badge, Row, Section } from '@/components/Rows';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { Button, Centered, Chip, ErrorText, Field } from '@/components/ui';
import { accessChoices, accessOf, confirmsAddress, dayLabel, errorText, personLabel, plural, withAccess, type Access } from '@/lib/admin-people';
import { confirm } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';

const KIND_HINTS = {
  personal: 'One person reads and replies.',
  shared: 'Shared inboxes add assignment and internal notes for teams.',
};

// What the bottom sheet shows; kept while it slides away.
type SheetKind = { kind: 'member'; userId: number } | { kind: 'add' };

export default function InboxScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: 'Inbox' }} />
      <AdminGate>
        <InboxLoader id={Number(id)} />
      </AdminGate>
    </>
  );
}

function InboxLoader({ id }: { id: number }) {
  const t = useTheme();
  const { api, active } = useAccounts();
  const mailboxes = useQuery({ queryKey: peopleKeys.mailboxes(active?.id), queryFn: () => listMailboxes(api!), enabled: !!api });
  const mailbox = mailboxes.data?.find((m) => m.id === id);
  if (mailboxes.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (!mailbox) {
    return (
      <Centered>
        {mailboxes.error ? <ErrorText>{errorText(mailboxes.error)}</ErrorText> : <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>Inbox not found</Text>}
        {mailboxes.error ? <Button title="Try again" kind="secondary" onPress={() => void mailboxes.refetch()} /> : <Button title="Back to inboxes" kind="secondary" onPress={leave} />}
      </Centered>
    );
  }
  // Keyed, so the form starts again from the saved values for another inbox.
  return <InboxDetail key={mailbox.id} mailbox={mailbox} refreshing={mailboxes.isRefetching} onRefresh={() => void mailboxes.refetch()} />;
}

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/admin/inboxes' as Href);
}

// Runs a change: a busy marker for its button, then haptics, a toast and fresh lists, or the
// server's reason it refused.
function useRun() {
  const qc = useQueryClient();
  const toast = useToast();
  const { active } = useAccounts();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, task: () => Promise<unknown>, done?: string, onError?: (message: string) => void): Promise<boolean> => {
    setBusy(key);
    try {
      await task();
      haptics.success();
      if (done) toast.show(done);
      void refreshPeople(qc, active?.id);
      return true;
    } catch (e) {
      haptics.warning();
      if (onError) onError(errorText(e));
      else toast.show(errorText(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { run, busy };
}

function InboxDetail({ mailbox, refreshing, onRefresh }: { mailbox: AdminMailbox; refreshing: boolean; onRefresh: () => void }) {
  const t = useTheme();
  const { api, active } = useAccounts();
  const domains = useQuery({ queryKey: peopleKeys.domains(active?.id), queryFn: () => listDomains(api!), enabled: !!api });
  const users = useQuery({ queryKey: peopleKeys.users(active?.id), queryFn: () => listUsers(api!), enabled: !!api });
  const { run, busy } = useRun();
  const [displayName, setDisplayName] = useState(mailbox.displayName);
  const [kind, setKind] = useState(mailbox.kind);
  const [saveError, setSaveError] = useState('');
  const [alias, setAlias] = useState('');
  const [aliasDomainId, setAliasDomainId] = useState(mailbox.domainId);
  const [aliasError, setAliasError] = useState('');
  const [sheet, setSheet] = useState<SheetKind>({ kind: 'add' });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');

  const domainList = domains.data ?? [];
  const aliasDomain = domainList.find((d) => d.id === aliasDomainId) ?? domainList[0];
  const patch: MailboxPatch = {};
  if (displayName.trim() !== mailbox.displayName) patch.displayName = displayName.trim();
  if (kind !== mailbox.kind) patch.kind = kind;
  const changed = Object.keys(patch).length > 0;
  const memberIds = new Set(mailbox.members.map((m) => m.userId));
  const others = (users.data ?? []).filter((u) => !memberIds.has(u.id));

  const openSheet = (s: SheetKind) => {
    setSheet(s);
    setSheetOpen(true);
  };

  const save = async () => {
    setSaveError('');
    await run('general', () => updateMailbox(api!, mailbox.id, patch), 'Saved', setSaveError);
  };

  const add = async () => {
    if (!aliasDomain) return;
    setAliasError('');
    const added = await run('alias', () => addAlias(api!, mailbox.id, alias.trim(), aliasDomain.id), 'Alias added', setAliasError);
    if (added) setAlias('');
  };

  const unalias = async (a: { id: number; address: string }) => {
    if (!(await confirm(`Remove ${a.address}?`, "Mail sent to this address no longer arrives in this inbox.", 'Remove', true))) return;
    await run(`alias-${a.id}`, () => removeAlias(api!, mailbox.id, a.id), 'Alias removed');
  };

  // Access is stored as the inbox's whole member list, so a change sends all of it.
  const changeAccess = (userId: number, access: Access) => {
    if (accessOf(mailbox.members, userId) === access) return;
    void run(`member-${userId}`, () => setMembers(api!, mailbox.id, withAccess(mailbox.members, userId, access)), 'Members saved');
  };

  const remove = () =>
    run(
      'delete',
      async () => {
        // The server checks the typed address again; it keeps addresses in lower case.
        await deleteMailbox(api!, mailbox.id, typed.trim().toLowerCase());
        leave();
      },
      'Inbox deleted',
    );

  const sheetMember = sheet.kind === 'member' ? mailbox.members.find((m) => m.userId === sheet.userId) : undefined;
  const sheetTitle = sheet.kind === 'member' ? (sheetMember ? sheetMember.name || sheetMember.email : undefined) : 'Add a member';
  const sheetOptions: SheetOption[] =
    sheet.kind === 'member'
      ? sheetMember
        ? accessChoices(accessOf(mailbox.members, sheetMember.userId), 'Remove from this inbox').map((c) => ({
            label: c.label,
            detail: c.detail,
            danger: c.danger,
            onPress: () => changeAccess(sheetMember.userId, c.access),
          }))
        : []
      : others.map((u) => ({ label: personLabel(u, others), detail: u.name ? u.email : undefined, onPress: () => changeAccess(u.id, 'send') }));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: mailbox.address }} />
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.primary} />}
      >
        <View style={styles.head}>
          <View style={styles.nameLine}>
            <Text style={[styles.title, { color: t.text }]}>{mailbox.address}</Text>
            {mailbox.isCatchAll && <Badge label="Catch-all" />}
          </View>
          <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18 }}>
            {mailbox.kind === 'shared' ? 'Shared inbox' : 'Personal inbox'} · created {dayLabel(mailbox.createdAt)} · {plural(mailbox.threads, 'conversation')}
            {mailbox.unread ? ` · ${mailbox.unread} unread` : ''}
            {mailbox.isCatchAll ? ' · catch-all for its domain' : ''}
          </Text>
        </View>

        <Section title="General">
          <View style={styles.form}>
            <Field label="Display name" value={displayName} onChangeText={setDisplayName} hint="The sender name on mail sent from this inbox." />
            <View style={styles.field}>
              <Text style={[styles.label, { color: t.text }]}>Type</Text>
              <View style={styles.chips}>
                <Chip label="Personal" active={kind === 'personal'} onPress={() => setKind('personal')} />
                <Chip label="Shared" active={kind === 'shared'} onPress={() => setKind('shared')} />
              </View>
              <Text style={[styles.hint, { color: t.muted }]}>{KIND_HINTS[kind]}</Text>
            </View>
            <ErrorText>{saveError}</ErrorText>
            <Button title="Save" onPress={() => void save()} loading={busy === 'general'} disabled={!changed || !!busy} />
          </View>
        </Section>

        <Section title="Aliases" note="Mail to these addresses lands in this inbox, and replies go out from the alias it was sent to. Plus addressing (name+anything@) works automatically.">
          {mailbox.aliases.length === 0 ? (
            <Row first label="No aliases yet" detail="Add another address that delivers into this inbox." />
          ) : (
            mailbox.aliases.map((a, i) => (
              <Row
                key={a.id}
                first={i === 0}
                label={a.address}
                right={<TextButton label="Remove" danger busy={busy === `alias-${a.id}`} disabled={!!busy} onPress={() => void unalias(a)} />}
              />
            ))
          )}
          <View style={[styles.form, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}>
            <AddressInput label="New alias" local={alias} onLocal={setAlias} domain={aliasDomain} domains={domainList} onDomain={setAliasDomainId} placeholder="new-alias" />
            <ErrorText>{aliasError}</ErrorText>
            <Button title="Add alias" kind="secondary" onPress={() => void add()} loading={busy === 'alias'} disabled={!alias.trim() || !aliasDomain || !!busy} />
          </View>
        </Section>

        <Section title={`Members · ${mailbox.members.length}`} note="Tap someone to change what they can do. Admins don't see inboxes they aren't members of.">
          {mailbox.members.length === 0 && <Row first label="No members" detail="Nobody can read this inbox yet." />}
          {mailbox.members.map((m, i) => (
            <Row
              key={m.userId}
              first={i === 0}
              label={m.name || m.email}
              detail={`${m.name ? m.email : ''}${m.name && !m.canSend ? ' · ' : ''}${m.canSend ? '' : 'read only'}` || undefined}
              right={busy === `member-${m.userId}` ? <ActivityIndicator color={t.primary} /> : undefined}
              onPress={busy ? undefined : () => openSheet({ kind: 'member', userId: m.userId })}
            />
          ))}
          {others.length > 0 && <Row label="Add a member" onPress={busy ? undefined : () => openSheet({ kind: 'add' })} />}
        </Section>

        <Section
          title="Delete"
          note={`${plural(mailbox.threads, 'conversation')}, attachments and ${plural(mailbox.aliases.length, 'alias', 'aliases')} are removed permanently. Export the inbox first in OpenInbox on the web (Settings → Import & export) if you need a copy.`}
        >
          {deleting ? (
            <View style={styles.form}>
              <Text style={{ color: t.text, fontSize: 14, lineHeight: 20 }}>
                This deletes the inbox and all its mail: {plural(mailbox.threads, 'conversation')}, {plural(mailbox.aliases.length, 'alias', 'aliases')} and its labels and filters. This can&apos;t be undone.
              </Text>
              <Field
                label="Type the address to confirm."
                value={typed}
                onChangeText={setTyped}
                placeholder={mailbox.address}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoFocus
              />
              <Button title="Delete inbox and mail" kind="danger" onPress={() => void remove()} loading={busy === 'delete'} disabled={!confirmsAddress(typed, mailbox.address) || (!!busy && busy !== 'delete')} />
              <Button
                title="Cancel"
                kind="secondary"
                onPress={() => {
                  setDeleting(false);
                  setTyped('');
                }}
              />
            </View>
          ) : (
            <Row first label="Delete this inbox and all its mail" danger onPress={() => setDeleting(true)} />
          )}
        </Section>
      </ScrollView>
      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={sheetTitle} options={sheetOptions} />
    </KeyboardAvoidingView>
  );
}

function TextButton({ label, onPress, danger, busy, disabled }: { label: string; onPress: () => void; danger?: boolean; busy?: boolean; disabled?: boolean }) {
  const t = useTheme();
  const color = danger ? t.danger : t.primary;
  if (busy) return <ActivityIndicator color={color} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={10}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.6 : 1 })}
    >
      <Text style={{ color, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

// A new address: its local part typed, its domain picked from the connected ones.
function AddressInput({
  label,
  local,
  onLocal,
  domain,
  domains,
  onDomain,
  placeholder,
}: {
  label: string;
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
      <Sheet visible={picking} onClose={() => setPicking(false)} title="Domain" options={domains.map((d) => ({ label: `@${d.name}`, onPress: () => onDomain(d.id) }))} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
  head: { gap: 6, paddingHorizontal: 4 },
  nameLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 22, fontWeight: '700', flexShrink: 1 },
  form: { padding: 14, gap: 14 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  address: { flexDirection: 'row', minHeight: 46, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  local: { flex: 1, paddingHorizontal: 12, fontSize: 15 },
  domain: { maxWidth: '55%', paddingHorizontal: 12, justifyContent: 'center', borderLeftWidth: 1 },
});
