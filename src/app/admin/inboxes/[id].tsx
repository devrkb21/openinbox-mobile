// One inbox: its display name and type, its aliases, who can read and send from it, and deleting
// it with all its mail. Mirrors the web app's inbox page.
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Inbox, Plus, SearchX, Trash2, User, UserPlus, Users } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  type AdminMailbox,
  type MailboxPatch,
} from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Row, Section } from '@/components/Rows';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { accessOf, confirmsAddress, dayLabel, errorText, personLabel, plural, withAccess, type Access } from '@/lib/admin-people';
import { confirm } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Badge, Button, EmptyState, ErrorState, Field, Icon, radius, Segmented, Skeleton, space, Txt } from '@/ui';
import { accessOptions, AddressInput, Choice, PersonRow } from './new';

const KIND_HINTS = {
  personal: 'One person reads and replies.',
  shared: 'Shared inboxes add assignment and internal notes for teams.',
};

const KINDS: { value: 'personal' | 'shared'; label: string }[] = [
  { value: 'personal', label: 'Personal' },
  { value: 'shared', label: 'Shared' },
];

const TILE = 56;

// What the bottom sheet shows; kept while it slides away.
type SheetKind = { kind: 'member'; userId: number } | { kind: 'add' };

export default function InboxScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <InboxLoader id={Number(id)} />
    </AdminGate>
  );
}

function InboxLoader({ id }: { id: number }) {
  const t = useTheme();
  const { api, active } = useAccounts();
  const mailboxes = useQuery({ queryKey: peopleKeys.mailboxes(active?.id), queryFn: () => listMailboxes(api!), enabled: !!api });
  const mailbox = mailboxes.data?.find((m) => m.id === id);
  if (mailboxes.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Inbox" onBack={leave} />
        <View accessibilityLabel="Loading" style={styles.page}>
          <View style={styles.head}>
            <Skeleton width={TILE} height={TILE} round={radius.lg} />
            <View style={[styles.headText, { gap: space.md, paddingTop: space.xs }]}>
              <Skeleton width="70%" height={22} />
              <Skeleton width="85%" />
            </View>
          </View>
          <View style={[styles.block, { backgroundColor: t.surface, height: 250 }]} />
          <View style={[styles.block, { backgroundColor: t.surface, height: 216 }]} />
        </View>
      </View>
    );
  }
  if (!mailbox) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Inbox" onBack={leave} />
        <View style={styles.center}>
          {mailboxes.error ? (
            <ErrorState message={errorText(mailboxes.error)} onRetry={() => void mailboxes.refetch()} />
          ) : (
            <EmptyState icon={SearchX} title="Inbox not found" action={<Button title="Back to inboxes" kind="secondary" size="md" onPress={leave} />} />
          )}
        </View>
      </View>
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
  const insets = useSafeAreaInsets();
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
        ? accessOptions(accessOf(mailbox.members, sheetMember.userId), (access) => changeAccess(sheetMember.userId, access), 'Remove from this inbox')
        : []
      : others.map((u) => ({ label: personLabel(u, others), detail: u.name ? u.email : undefined, icon: User, onPress: () => changeAccess(u.id, 'send') }));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title={mailbox.address} onBack={leave} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.primary} />}
        >
          <View style={styles.head}>
            <View style={[styles.tile, { backgroundColor: t.primarySoft }]}>
              <Icon icon={mailbox.kind === 'shared' ? Users : Inbox} size={26} color={t.primarySoftText} />
            </View>
            <View style={styles.headText}>
              <Txt variant="title">{mailbox.address}</Txt>
              {mailbox.isCatchAll ? (
                <View style={styles.badges}>
                  <Badge label="Catch-all" />
                </View>
              ) : null}
              <Txt variant="caption" color={t.muted}>
                {mailbox.kind === 'shared' ? 'Shared inbox' : 'Personal inbox'} · created {dayLabel(mailbox.createdAt)} · {plural(mailbox.threads, 'conversation')}
                {mailbox.unread ? ` · ${mailbox.unread} unread` : ''}
                {mailbox.isCatchAll ? ' · catch-all for its domain' : ''}
              </Txt>
            </View>
          </View>

          <Section title="General">
            <View style={styles.form}>
              <Field label="Display name" value={displayName} onChangeText={setDisplayName} hint="The sender name on mail sent from this inbox." />
              <Choice label="Type" hint={KIND_HINTS[kind]}>
                <Segmented value={kind} options={KINDS} onChange={setKind} />
              </Choice>
              {saveError ? (
                <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
                  {saveError}
                </Txt>
              ) : null}
              <Button title="Save" onPress={() => void save()} loading={busy === 'general'} disabled={!changed || !!busy} />
            </View>
          </Section>

          <Section title="Aliases" note="Mail to these addresses lands in this inbox, and replies go out from the alias it was sent to. Plus addressing (name+anything@) works automatically.">
            {mailbox.aliases.length === 0 ? (
              <Row first icon={AtSign} iconColor={t.faint} label="No aliases yet" detail="Add another address that delivers into this inbox." />
            ) : (
              mailbox.aliases.map((a, i) => (
                <Row
                  key={a.id}
                  first={i === 0}
                  icon={AtSign}
                  label={a.address}
                  right={<Button size="sm" kind="dangerSoft" title="Remove" loading={busy === `alias-${a.id}`} disabled={!!busy} onPress={() => void unalias(a)} />}
                />
              ))
            )}
            <View style={[styles.form, { borderTopWidth: 1, borderTopColor: t.border }]}>
              <AddressInput label="New alias" local={alias} onLocal={setAlias} domain={aliasDomain} domains={domainList} onDomain={setAliasDomainId} placeholder="new-alias" />
              {aliasError ? (
                <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
                  {aliasError}
                </Txt>
              ) : null}
              <Button title="Add alias" kind="secondary" icon={Plus} onPress={() => void add()} loading={busy === 'alias'} disabled={!alias.trim() || !aliasDomain || !!busy} />
            </View>
          </Section>

          <Section title={`Members · ${mailbox.members.length}`} note="Tap someone to change what they can do. Admins don't see inboxes they aren't members of.">
            {mailbox.members.length === 0 && <Row first icon={Users} iconColor={t.faint} label="No members" detail="Nobody can read this inbox yet." />}
            {mailbox.members.map((m, i) => (
              <PersonRow
                key={m.userId}
                first={i === 0}
                name={m.name}
                email={m.email}
                detail={`${m.name ? m.email : ''}${m.name && !m.canSend ? ' · ' : ''}${m.canSend ? '' : 'read only'}` || undefined}
                right={busy === `member-${m.userId}` ? <ActivityIndicator color={t.primary} /> : undefined}
                onPress={busy ? undefined : () => openSheet({ kind: 'member', userId: m.userId })}
              />
            ))}
            {others.length > 0 && <Row icon={UserPlus} label="Add a member" onPress={busy ? undefined : () => openSheet({ kind: 'add' })} />}
          </Section>

          <Section
            title="Delete"
            note={`${plural(mailbox.threads, 'conversation')}, attachments and ${plural(mailbox.aliases.length, 'alias', 'aliases')} are removed permanently. Export the inbox first in OpenInbox on the web (Settings → Import & export) if you need a copy.`}
          >
            {deleting ? (
              <View style={styles.form}>
                <Txt variant="callout">
                  This deletes the inbox and all its mail: {plural(mailbox.threads, 'conversation')}, {plural(mailbox.aliases.length, 'alias', 'aliases')} and its labels and filters. This can&apos;t be undone.
                </Txt>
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
                <View style={{ gap: space.md }}>
                  <Button
                    title="Delete inbox and mail"
                    kind="dangerSoft"
                    icon={Trash2}
                    onPress={() => void remove()}
                    loading={busy === 'delete'}
                    disabled={!confirmsAddress(typed, mailbox.address) || (!!busy && busy !== 'delete')}
                  />
                  <Button
                    title="Cancel"
                    kind="secondary"
                    onPress={() => {
                      setDeleting(false);
                      setTyped('');
                    }}
                  />
                </View>
              </View>
            ) : (
              <Row first danger icon={Trash2} label="Delete this inbox and all its mail" onPress={() => setDeleting(true)} />
            )}
          </Section>
        </ScrollView>
      </KeyboardAvoidingView>
      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={sheetTitle} options={sheetOptions} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 640, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  head: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start', paddingHorizontal: space.xs },
  headText: { flex: 1, gap: 6 },
  tile: { width: TILE, height: TILE, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  form: { padding: space.lg, gap: space.lg },
  block: { borderRadius: radius.lg },
});
