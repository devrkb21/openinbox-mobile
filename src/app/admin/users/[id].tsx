// One user: their name, sign-in email and role; sign-in and security (disable, two-factor,
// password); the inboxes they can read; and deleting them. Mirrors the web app's user page, and
// offers only what the server allows (see userRules).
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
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
import { Badge, Row, Section } from '@/components/Rows';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { Button, Centered, Chip, ErrorText, Field } from '@/components/ui';
import {
  accessChoices,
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
import { avatarColor, initials } from '@/lib/avatar';
import { confirm } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
const AVATAR = 56;

// What the bottom sheet shows. Kept while it slides away, so its content doesn't change under
// the finger.
type SheetKind = { kind: 'access'; mailboxId: number } | { kind: 'delete' } | { kind: 'password'; password: string };

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: 'User' }} />
      <AdminGate>
        <UserLoader id={Number(id)} />
      </AdminGate>
    </>
  );
}

function UserLoader({ id }: { id: number }) {
  const t = useTheme();
  const { api, active } = useAccounts();
  const users = useQuery({ queryKey: peopleKeys.users(active?.id), queryFn: () => listUsers(api!), enabled: !!api });
  const user = users.data?.find((u) => u.id === id);
  if (users.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (!user) {
    return (
      <Centered>
        {users.error ? <ErrorText>{errorText(users.error)}</ErrorText> : <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>User not found</Text>}
        {users.error ? <Button title="Try again" kind="secondary" onPress={() => void users.refetch()} /> : <Button title="Back to users" kind="secondary" onPress={leave} />}
      </Centered>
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
      ? accessChoices(accessOf(sheetMailbox.members, user.id)).map((c) => ({ label: c.label, detail: c.detail, danger: c.danger, onPress: () => changeAccess(sheetMailbox.id, c.access) }))
      : sheet.kind === 'delete'
        ? [
            { label: 'Nobody', detail: 'Their inbox access ends with them.', onPress: () => afterSheet(() => void remove(null)) },
            ...others.map((u) => ({ label: personLabel(u, others), detail: u.name ? u.email : undefined, onPress: () => afterSheet(() => void remove(u)) })),
          ]
        : undefined;
  const details = sheet.kind === 'password' && active ? signInDetails(active.server, user.email, sheet.password) : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: label }} />
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.primary} />}
      >
        <View style={styles.head}>
          <View style={[styles.avatar, { backgroundColor: avatarColor(user.email) }]}>
            <Text style={styles.avatarText}>{initials({ name: user.name, address: user.email })}</Text>
          </View>
          <View style={styles.headText}>
            <Text style={[styles.title, { color: t.text }]}>
              {label}
              {rules.isMe ? <Text style={{ color: t.faint, fontWeight: '400' }}> (you)</Text> : null}
            </Text>
            <View style={styles.badges}>
              <Badge label={roleLabel(user.role)} tone={rules.isOwner ? 'primary' : 'neutral'} />
              {!enabled && <Badge label="Disabled" tone="bad" />}
              {user.totpEnabled && <Badge label="Two-factor" tone="good" />}
            </View>
            <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18 }}>
              {user.email} · added {dayLabel(user.createdAt)} · {user.lastLoginAt ? `last signed in ${timeAgo(user.lastLoginAt)}` : 'never signed in'}
            </Text>
          </View>
        </View>

        <Section title="General">
          <View style={styles.form}>
            <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
            <Field label="Sign-in email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
            <View style={styles.field}>
              <Text style={[styles.label, { color: t.text }]}>Role</Text>
              {rules.isOwner ? (
                <>
                  <Text style={{ color: t.text, fontSize: 15, lineHeight: 21 }}>Owner: full access, including recovery with the recovery key.</Text>
                  <Text style={[styles.hint, { color: t.muted }]}>The owner set up this server. Ownership cannot be changed here.</Text>
                </>
              ) : (
                <>
                  <View style={styles.chips}>
                    <Chip label="Member" active={role === 'member'} onPress={() => setRole('member')} />
                    <Chip label="Admin" active={role === 'admin'} onPress={() => setRole('admin')} />
                  </View>
                  <Text style={[styles.hint, { color: t.muted }]}>{role === 'admin' ? 'Manages domains, providers, inboxes and users.' : 'Uses their inboxes and nothing else.'}</Text>
                </>
              )}
            </View>
            <ErrorText>{saveError}</ErrorText>
            <Button title="Save" onPress={() => void save()} loading={busy === 'general'} disabled={!changed || !!busy} />
          </View>
        </Section>

        <Section title="Sign-in and security" note={securityNote(rules, user.totpEnabled)}>
          <Row
            first
            label="Sign-in"
            detail={enabled ? 'Allowed' : 'Disabled'}
            right={rules.canChangeStatus ? <TextButton label={enabled ? 'Disable' : 'Enable'} danger={enabled} busy={busy === 'status'} disabled={!!busy} onPress={() => void toggleSignIn()} /> : undefined}
          />
          <Row
            label="Two-factor"
            detail={user.totpEnabled ? 'On' : 'Off'}
            right={user.totpEnabled && rules.canResetTwoFactor ? <TextButton label="Turn off" busy={busy === '2fa'} disabled={!!busy} onPress={() => void turnOffTwoFactor()} /> : undefined}
          />
          <Row
            label="Password"
            detail={user.mustChangePassword ? 'Temporary' : 'Set'}
            right={rules.canResetPassword && !rules.isMe ? <TextButton label="Reset" busy={busy === 'reset'} disabled={!!busy} onPress={() => void reset()} /> : undefined}
          />
          <Row label="Last sign-in" detail={lastSignIn(user)} />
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
            <Row first label="Delete user" danger right={busy === 'delete' ? <ActivityIndicator color={t.danger} /> : undefined} onPress={busy ? undefined : () => openSheet({ kind: 'delete' })} />
          </Section>
        )}
      </ScrollView>

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={sheetTitle} options={sheetOptions}>
        {details ? (
          <View style={styles.secret}>
            <Text style={{ color: t.muted, fontSize: 14, lineHeight: 20 }}>
              Send them to {firstName(user.name)} privately. The password works once; they&apos;ll choose a new one.
            </Text>
            <View style={[styles.secretCard, { borderColor: t.border }]}>
              {details.rows.map(([k, v], i) => {
                const secret = k === 'Password';
                return (
                  <View key={k} style={[styles.secretRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: t.faint, fontSize: 12.5 }}>{k}</Text>
                      <Text selectable style={{ color: t.text, fontSize: 15, fontFamily: secret ? MONO : undefined }}>
                        {v}
                      </Text>
                    </View>
                    {secret && <TextButton label="Copy" onPress={() => void copy(v)} />}
                  </View>
                );
              })}
            </View>
            <Button title="Copy all" kind="secondary" onPress={() => void copy(details.text)} />
            <Button title="Done" onPress={() => setSheetOpen(false)} />
          </View>
        ) : null}
      </Sheet>
    </KeyboardAvoidingView>
  );
}

// Why an action is missing, in the server's terms.
function securityNote(rules: UserRules, totpEnabled: boolean): string | undefined {
  if (rules.isMe) return "You can't disable yourself. Change your own password in OpenInbox on the web: resetting it here would disconnect this phone.";
  if (rules.isOwner) return `The owner can't be disabled.${totpEnabled ? ' Only the owner can reset the owner password or turn off their two-factor.' : ' Only the owner can reset the owner password.'}`;
  return undefined;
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

const styles = StyleSheet.create({
  page: { padding: 16, gap: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', gap: 14, alignItems: 'flex-start', paddingHorizontal: 4 },
  headText: { flex: 1, gap: 6 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 20 },
  title: { fontSize: 22, fontWeight: '700' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  form: { padding: 14, gap: 16 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  secret: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8, gap: 12 },
  secretCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, overflow: 'hidden' },
  secretRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
});
