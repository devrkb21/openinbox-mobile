// A new inbox, as the web app's "New inbox" dialog: an address on a connected domain, a display
// name, personal or shared, and who can read it (POST /mailboxes).
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Check, ChevronDown, ChevronRight, Eye, Send, UserMinus } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createMailbox, listDomains, listUsers, peopleKeys, refreshPeople, type AdminDomain, type MemberInput } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Row, Section } from '@/components/Rows';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { ACCESS_LABELS, accessChoices, accessOf, errorText, withAccess, type Access } from '@/lib/admin-people';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Avatar, Badge, Button, Field, Icon, radius, Segmented, space, Tap, Txt } from '@/ui';

const KIND_HINTS = {
  personal: 'One person reads and replies.',
  shared: 'Shared inboxes add assignment and internal notes for teams.',
};

// As wide as a Row's icon tile, so names line up with the rows around them.
const PICTURE = 32;

const KINDS: { value: 'personal' | 'shared'; label: string }[] = [
  { value: 'personal', label: 'Personal' },
  { value: 'shared', label: 'Shared' },
];

export default function NewInboxScreen() {
  return (
    <AdminGate>
      <NewInbox />
    </AdminGate>
  );
}

function NewInbox() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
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
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title="New inbox" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]} keyboardShouldPersistTaps="handled">
          <Txt variant="callout" color={t.muted} style={styles.intro}>
            An address that receives mail, with its own folders and labels. For a person, add a user instead: that creates their inbox.
          </Txt>
          <AddressInput
            label="Address"
            hint={noDomains ? 'Add a domain first, then create inboxes on it.' : undefined}
            local={localPart}
            onLocal={setLocalPart}
            domain={domain}
            domains={domainList}
            onDomain={setDomainId}
            placeholder="support"
            autoFocus
          />
          <Field label="Display name" value={displayName} onChangeText={setDisplayName} placeholder="Acme Support" hint="The sender name on mail sent from this inbox." />
          <Choice label="Type" hint={KIND_HINTS[kind]}>
            <Segmented value={kind} options={KINDS} onChange={setKind} />
          </Choice>

          <Section title="Members" note='Members can read this inbox. Choose "Read only" for people who should not send from it.'>
            {users.isLoading ? (
              <Row first label="Loading people…" />
            ) : users.error && !users.data ? (
              <Row first label={errorText(users.error)} />
            ) : (
              (users.data ?? []).map((u, i) => {
                const access = accessOf(members, u.id);
                return (
                  <PersonRow
                    key={u.id}
                    first={i === 0}
                    name={u.name}
                    email={u.email}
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

          {error ? (
            <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
              {error}
            </Txt>
          ) : null}
          <Button title="Create inbox" onPress={() => void submit()} loading={busy} disabled={!localPart.trim() || !domain} />
        </ScrollView>
      </KeyboardAvoidingView>
      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={pickedUser ? pickedUser.name || pickedUser.email : undefined}
        options={
          pickedUser
            ? accessOptions(accessOf(members, pickedUser.id), (access) => {
                haptics.select();
                setMembers((list) => withAccess(list, pickedUser.id, access));
              })
            : undefined
        }
      />
    </View>
  );
}

// The pieces below are shared with the other inbox and user screens, which import them from here.

// A small choice in a form, labelled like a Field, with a line under it about the pick.
export function Choice({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="callout" weight="medium" color={t.muted}>
        {label}
      </Txt>
      {children}
      {hint ? (
        <Txt variant="caption" color={t.faint}>
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

// The choices in a sheet that changes someone's access to an inbox. The current one shows a check.
export function accessOptions(current: Access, onPick: (access: Access) => void, noneLabel?: string): SheetOption[] {
  return accessChoices(current, noneLabel).map((c) => ({
    label: c.access === 'none' ? c.label : ACCESS_LABELS[c.access],
    detail: c.detail,
    danger: c.danger,
    icon: c.access === current ? Check : c.access === 'send' ? Send : c.access === 'read' ? Eye : UserMinus,
    onPress: () => onPick(c.access),
  }));
}

// A person in a card of rows: their picture, name and a second line.
export function PersonRow({
  name,
  email,
  detail,
  right,
  onPress,
  first,
}: {
  name: string;
  email: string;
  detail?: string;
  right?: ReactNode;
  onPress?: () => void;
  first?: boolean;
}) {
  const t = useTheme();
  const label = name || email;
  const body = (
    <View style={styles.person}>
      <Avatar person={{ name, email }} size={PICTURE} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="body" weight="medium" numberOfLines={1}>
          {label}
        </Txt>
        {detail ? (
          <Txt variant="caption" color={t.muted} numberOfLines={2}>
            {detail}
          </Txt>
        ) : null}
      </View>
      {right}
      {onPress ? <Icon icon={ChevronRight} size={18} color={t.faint} /> : null}
    </View>
  );
  return (
    <View>
      {first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: space.lg + PICTURE + space.md }} />}
      {onPress ? (
        <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} scale={1} highlight={t.surface2}>
          {body}
        </Tap>
      ) : (
        body
      )}
    </View>
  );
}

// A new address: its local part typed, its domain picked from the connected ones.
export function AddressInput({
  label,
  hint,
  local,
  onLocal,
  domain,
  domains,
  onDomain,
  placeholder,
  autoFocus,
}: {
  label: string;
  hint?: string;
  local: string;
  onLocal: (v: string) => void;
  domain: AdminDomain | undefined;
  domains: AdminDomain[];
  onDomain: (id: number) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const t = useTheme();
  const [picking, setPicking] = useState(false);
  const many = domains.length > 1;
  const name = (
    <Txt variant="callout" weight="medium" color={t.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
      @{domain?.name ?? '…'}
    </Txt>
  );
  return (
    <View>
      <Field
        label={label}
        hint={hint}
        value={local}
        onChangeText={(v) => onLocal(v.trim())}
        placeholder={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus}
        keyboardType="email-address"
        right={
          many ? (
            <Tap
              accessibilityRole="button"
              accessibilityLabel={domain ? `Domain ${domain.name}` : 'Domain'}
              accessibilityHint="Choose another domain"
              onPress={() => setPicking(true)}
              style={[styles.domain, { backgroundColor: t.surface2 }]}
            >
              {name}
              <Icon icon={ChevronDown} size={16} color={t.muted} />
            </Tap>
          ) : (
            <View accessible accessibilityLabel={domain ? `Domain ${domain.name}` : 'Domain'} style={[styles.domain, { backgroundColor: t.surface2 }]}>
              {name}
            </View>
          )
        }
      />
      <Sheet
        visible={picking}
        onClose={() => setPicking(false)}
        title="Domain"
        options={domains.map((d) => ({ label: `@${d.name}`, icon: d.id === domain?.id ? Check : AtSign, onPress: () => onDomain(d.id) }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 640, width: '100%', alignSelf: 'center' },
  intro: { paddingHorizontal: space.xs },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 11, minHeight: 54 },
  domain: { flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: '55%', height: 34, paddingHorizontal: space.md, marginLeft: space.sm, marginRight: -space.xs, borderRadius: radius.sm },
});
