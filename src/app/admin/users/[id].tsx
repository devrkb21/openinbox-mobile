// One user: their name, sign-in email and role; sign-in and security (disable, two-factor,
// password); the inboxes they can read; and deleting them. Mirrors the web app's user page, and
// offers only what the server allows (see userRules).
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Clock, Copy, Inbox, KeyRound, LogIn, ShieldCheck, Trash2, User, Users, UserX } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  deleteUser,
  listMailboxes,
  listUsers,
  peopleKeys,
  refreshPeople,
  resetPassword,
  resetTwoFactor,
  setMembers,
  updateUser,
  type AdminUser,
} from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { useMe } from '@/accounts/useMe';
import { AdminGate } from '@/components/AdminGate';
import { Row, Section } from '@/components/Rows';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import {
  accessOf,
  dayLabel,
  errorText,
  firstName,
  kindLabel,
  lastSignIn,
  personLabel,
  plural,
  roleLabel,
  signInDetails,
  timeAgo,
  userPatch,
  userRules,
  withAccess,
  type Access,
  type UserRules,
} from '@/lib/admin-people';
import { confirm } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Avatar, Badge, Button, EmptyState, ErrorState, Field, radius, Segmented, Skeleton, space, Txt } from '@/ui';
import { accessOptions, Choice } from '../inboxes/new';
import { SignInCard } from './new';

const AVATAR = 56;

const ROLES: { value: 'member' | 'admin'; label: string }[] = [
  { value: 'member', label: 'Member' },
  { value: 'admin', label: 'Admin' },
];

// What the bottom sheet shows. Kept while it slides away, so its content doesn't change under
// the finger.
type SheetKind = { kind: 'access'; mailboxId: number } | { kind: 'delete' } | { kind: 'password'; password: string };

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <UserLoader id={Number(id)} />
    </AdminGate>
  );
}

function UserLoader({ id }: { id: number }) {
  const t = useTheme();
  const { api, active } = useAccounts();
  const users = useQuery({ queryKey: peopleKeys.users(active?.id), queryFn: () => listUsers(api!), enabled: !!api });
  const user = users.data?.find((u) => u.id === id);
  if (users.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="User" onBack={leave} />
        <View accessibilityLabel="Loading" style={styles.page}>
          <View style={styles.head}>
            <Skeleton width={AVATAR} height={AVATAR} round={AVATAR / 2} />
            <View style={[styles.headText, { gap: space.md, paddingTop: space.xs }]}>
              <Skeleton width="60%" height={22} />
              <Skeleton width="85%" />
            </View>
          </View>
          <View style={[styles.block, { backgroundColor: t.surface, height: 280 }]} />
          <View style={[styles.block, { backgroundColor: t.surface, height: 216 }]} />
        </View>
      </View>
    );
  }
  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="User" onBack={leave} />
        <View style={styles.center}>
          {users.error ? (
            <ErrorState message={errorText(users.error)} onRetry={() => void users.refetch()} />
          ) : (
            <EmptyState icon={UserX} title="User not found" action={<Button title="Back to users" kind="secondary" size="md" onPress={leave} />} />
          )}
        </View>
      </View>
    );
  }
  // Keyed, so the form starts again from the saved values for another user.
  return <UserDetail key={user.id} user={user} users={users.data ?? []} refreshing={users.isRefetching} onRefresh={() => void users.refetch()} />;
}

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/admin/users' as Href);
}

// iOS won't show an alert while the sheet that asked for it is still sliding away.
function afterSheet(next: () => void) {
  if (Platform.OS === 'ios') setTimeout(next, 400);
  else next();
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

function UserDetail({ user, users, refreshing, onRefresh }: { user: AdminUser; users: AdminUser[]; refreshing: boolean; onRefresh: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const toast = useToast();
  const { api, active } = useAccounts();
  const { me } = useMe();
  const mailboxes = useQuery({ queryKey: peopleKeys.mailboxes(active?.id), queryFn: () => listMailboxes(api!), enabled: !!api });
  const { run, busy } = useRun();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<'member' | 'admin'>(user.role === 'admin' ? 'admin' : 'member');
  const [saveError, setSaveError] = useState('');
  const [sheet, setSheet] = useState<SheetKind>({ kind: 'delete' });
  const [sheetOpen, setSheetOpen] = useState(false);
  const rules = userRules(user, me?.user.id);
  const label = user.name || user.email;
  const patch = userPatch(user, { name, email, role });
  const changed = Object.keys(patch).length > 0;
  const enabled = user.status === 'active';

  const openSheet = (s: SheetKind) => {
    setSheet(s);
    setSheetOpen(true);
  };

  const save = async () => {
    // Without admin, this phone can't come back to this screen.
    if (rules.isMe && patch.role === 'member' && !(await confirm('Make yourself a member?', 'You lose admin access, on this phone too.', 'Make me a member', true))) return;
    setSaveError('');
    const saved = await run('general', () => updateUser(api!, user.id, patch), 'User updated', setSaveError);
    // A new role of one's own decides what this phone may do.
    if (saved && rules.isMe && patch.role) void qc.invalidateQueries({ queryKey: ['me', active?.id] });
  };

  const toggleSignIn = async () => {
    if (enabled && !(await confirm(`Disable sign-in for ${label}?`, "They're signed out everywhere and can't sign in until you enable sign-in again. Their inboxes and mail are kept.", 'Disable', true))) return;
    await run('status', () => updateUser(api!, user.id, { status: enabled ? 'disabled' : 'active' }), enabled ? 'Sign-in disabled' : 'Sign-in enabled');
  };

  const turnOffTwoFactor = async () => {
    if (!(await confirm(`Turn off two-factor for ${label}?`, 'They sign in with their password alone until they set up two-factor again.', 'Turn off', true))) return;
    await run('2fa', () => resetTwoFactor(api!, user.id), 'Two-factor turned off for this user');
  };

  const reset = async () => {
    if (
      !(await confirm(
        `Reset ${label}'s password?`,
        "They get a temporary password to sign in with and are signed out everywhere. Their API keys and connected phones stop working.",
        'Reset password',
        true,
      ))
    )
      return;
    await run('reset', async () => {
      const r = await resetPassword(api!, user.id);
      openSheet({ kind: 'password', password: r.password });
    });
  };

  const changeAccess = (mailboxId: number, access: Access) => {
    // The list as it is now, not as it was when the sheet opened.
    const m = mailboxes.data?.find((x) => x.id === mailboxId);
    if (!m || accessOf(m.members, user.id) === access) return;
    void run(`access-${m.id}`, () => setMembers(api!, m.id, withAccess(m.members, user.id, access)), access === 'none' ? `Removed from ${m.address}` : 'Access saved');
  };

  const remove = async (to: AdminUser | null) => {
    const moved = to ? ` Their inboxes and assigned conversations move to ${to.name || to.email}.` : '';
    if (!(await confirm(`Delete ${label}?`, `They lose access immediately. Their inboxes and mail are kept.${moved}`, 'Delete user', true))) return;
    await run(
      'delete',
      async () => {
        await deleteUser(api!, user.id, to?.id);
        leave();
      },
      'User deleted',
    );
  };

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    haptics.tap();
    toast.show('Copied');
  };

  const sheetMailbox = sheet.kind === 'access' ? mailboxes.data?.find((m) => m.id === sheet.mailboxId) : undefined;
  const others = users.filter((u) => u.id !== user.id);
  const sheetTitle = sheet.kind === 'access' ? sheetMailbox?.address : sheet.kind === 'delete' ? 'Give their inbox access and assigned conversations to' : 'Share these sign-in details';
  const sheetOptions: SheetOption[] | undefined =
    sheet.kind === 'access' && sheetMailbox
      ? accessOptions(accessOf(sheetMailbox.members, user.id), (access) => changeAccess(sheetMailbox.id, access))
      : sheet.kind === 'delete'
        ? [
            { label: 'Nobody', detail: 'Their inbox access ends with them.', icon: UserX, onPress: () => afterSheet(() => void remove(null)) },
            ...others.map((u) => ({ label: personLabel(u, others), detail: u.name ? u.email : undefined, icon: User, onPress: () => afterSheet(() => void remove(u)) })),
          ]
        : undefined;
  const details = sheet.kind === 'password' && active ? signInDetails(active.server, user.email, sheet.password) : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title={label} onBack={leave} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.primary} />}
        >
          <View style={styles.head}>
            <Avatar person={{ name: user.name, email: user.email }} size={AVATAR} />
            <View style={styles.headText}>
              <Txt variant="title">
                {label}
                {rules.isMe ? (
                  <Txt variant="title" weight="regular" color={t.faint}>
                    {' '}
                    (you)
                  </Txt>
                ) : null}
              </Txt>
              <View style={styles.badges}>
                <Badge label={roleLabel(user.role)} tone={rules.isOwner ? 'primary' : 'neutral'} />
                {!enabled && <Badge label="Disabled" tone="bad" />}
                {user.totpEnabled && <Badge label="Two-factor" tone="good" />}
              </View>
              <Txt variant="caption" color={t.muted}>
                {user.email} · added {dayLabel(user.createdAt)} · {user.lastLoginAt ? `last signed in ${timeAgo(user.lastLoginAt)}` : 'never signed in'}
              </Txt>
            </View>
          </View>

          <Section title="General">
            <View style={styles.form}>
              <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
              <Field label="Sign-in email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
              {rules.isOwner ? (
                <Choice label="Role" hint="The owner set up this server. Ownership cannot be changed here.">
                  <Txt variant="body">Owner: full access, including recovery with the recovery key.</Txt>
                </Choice>
              ) : (
                <Choice label="Role" hint={role === 'admin' ? 'Manages domains, providers, inboxes and users.' : 'Uses their inboxes and nothing else.'}>
                  <Segmented value={role} options={ROLES} onChange={setRole} />
                </Choice>
              )}
              {saveError ? (
                <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
                  {saveError}
                </Txt>
              ) : null}
              <Button title="Save" onPress={() => void save()} loading={busy === 'general'} disabled={!changed || !!busy} />
            </View>
          </Section>

          <Section title="Sign-in and security" note={securityNote(rules, user.totpEnabled)}>
            <Row
              first
              icon={LogIn}
              label="Sign-in"
              detail={enabled ? 'Allowed' : 'Disabled'}
              right={
                rules.canChangeStatus ? (
                  <Button size="sm" kind={enabled ? 'dangerSoft' : 'secondary'} title={enabled ? 'Disable' : 'Enable'} loading={busy === 'status'} disabled={!!busy} onPress={() => void toggleSignIn()} />
                ) : undefined
              }
            />
            <Row
              icon={ShieldCheck}
              label="Two-factor"
              detail={user.totpEnabled ? 'On' : 'Off'}
              right={
                user.totpEnabled && rules.canResetTwoFactor ? (
                  <Button size="sm" kind="secondary" title="Turn off" loading={busy === '2fa'} disabled={!!busy} onPress={() => void turnOffTwoFactor()} />
                ) : undefined
              }
            />
            <Row
              icon={KeyRound}
              label="Password"
              detail={user.mustChangePassword ? 'Temporary' : 'Set'}
              right={
                rules.canResetPassword && !rules.isMe ? <Button size="sm" kind="secondary" title="Reset" loading={busy === 'reset'} disabled={!!busy} onPress={() => void reset()} /> : undefined
              }
            />
            <Row icon={Clock} label="Last sign-in" detail={lastSignIn(user)} />
          </Section>

          <Section title="Inbox access" note="The inboxes this person can read. Tap one to change their access. Admins don't see inboxes they aren't members of.">
            {mailboxes.isLoading ? (
              <Row first label="Loading inboxes…" />
            ) : mailboxes.error && !mailboxes.data ? (
              <Row first label={errorText(mailboxes.error)} detail="Pull down to try again." />
            ) : !mailboxes.data?.length ? (
              <Row first label="No inboxes yet." />
            ) : (
              mailboxes.data.map((m, i) => {
                const access = accessOf(m.members, user.id);
                return (
                  <Row
                    key={m.id}
                    first={i === 0}
                    icon={m.kind === 'shared' ? Users : Inbox}
                    iconColor={access === 'none' ? t.faint : t.primary}
                    label={m.address}
                    detail={`${kindLabel(m.kind)} · ${plural(m.members.length, 'member')}`}
                    right={
                      busy === `access-${m.id}` ? (
                        <ActivityIndicator color={t.primary} />
                      ) : access === 'none' ? undefined : (
                        <Badge label={access === 'send' ? 'Read and send' : 'Read only'} tone={access === 'send' ? 'good' : 'neutral'} />
                      )
                    }
                    onPress={() => openSheet({ kind: 'access', mailboxId: m.id })}
                  />
                );
              })
            )}
          </Section>

          {rules.canDelete && (
            <Section note="They lose access immediately. Their inboxes and mail are kept, and you can hand their access to someone else.">
              <Row
                first
                danger
                icon={Trash2}
                label="Delete user"
                right={busy === 'delete' ? <ActivityIndicator color={t.danger} /> : undefined}
                onPress={busy ? undefined : () => openSheet({ kind: 'delete' })}
              />
            </Section>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={sheetTitle} options={sheetOptions}>
        {details ? (
          <View style={styles.secret}>
            <Txt variant="callout" color={t.muted}>
              Send them to {firstName(user.name)} privately. The password works once; they&apos;ll choose a new one.
            </Txt>
            <SignInCard rows={details.rows} onCopy={(text) => void copy(text)} />
            <Button title="Copy all" kind="secondary" icon={Copy} onPress={() => void copy(details.text)} />
            <Button title="Done" onPress={() => setSheetOpen(false)} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

// Why an action is missing, in the server's terms.
function securityNote(rules: UserRules, totpEnabled: boolean): string | undefined {
  if (rules.isMe) return "You can't disable yourself. Change your own password in OpenInbox on the web: resetting it here would disconnect this phone.";
  if (rules.isOwner) return `The owner can't be disabled.${totpEnabled ? ' Only the owner can reset the owner password or turn off their two-factor.' : ' Only the owner can reset the owner password.'}`;
  return undefined;
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 640, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  head: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start', paddingHorizontal: space.xs },
  headText: { flex: 1, gap: 6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  form: { padding: space.lg, gap: space.lg },
  block: { borderRadius: radius.lg },
  secret: { paddingHorizontal: space.xl, paddingTop: space.xs, paddingBottom: space.sm, gap: space.md },
});
