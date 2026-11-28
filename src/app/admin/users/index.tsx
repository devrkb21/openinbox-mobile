// Users: the people who can sign in, with their role, two-factor and last sign-in, filtered by name
// or role. Mirrors the web app's Admin → Users page (GET /users).
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listUsers, peopleKeys, type AdminUser } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { useMe } from '@/accounts/useMe';
import { AdminGate } from '@/components/AdminGate';
import { Badge } from '@/components/Rows';
import { Button, Centered, Chip, ErrorText } from '@/components/ui';
import { errorText, filterUsers, inboxesLabel, lastSignIn, roleLabel, userCounts, type UserFilter } from '@/lib/admin-people';
import { avatarColor, initials } from '@/lib/avatar';
import { useTheme } from '@/lib/theme';

const AVATAR = 40;

export default function UsersScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Users' }} />
      <AdminGate>
        <Users />
      </AdminGate>
    </>
  );
}

function Users() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { api, active } = useAccounts();
  const { me } = useMe();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const users = useQuery({ queryKey: peopleKeys.users(active?.id), queryFn: () => listUsers(api!), enabled: !!api });
  const list = useMemo(() => users.data ?? [], [users.data]);
  const counts = useMemo(() => userCounts(list), [list]);
  // The Disabled chip goes away with the last disabled user; the list then shows everyone.
  const shownFilter: UserFilter = filter === 'disabled' && !counts.disabled ? 'all' : filter;
  const shown = useMemo(() => filterUsers(list, query, shownFilter), [list, query, shownFilter]);
  const meId = me?.user.id;

  const renderItem = useCallback(({ item }: { item: AdminUser }) => <UserRow user={item} isMe={item.id === meId} />, [meId]);

  if (users.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (users.error && !users.data) {
    return (
      <Centered>
        <ErrorText>{errorText(users.error)}</ErrorText>
        <Button title="Try again" kind="secondary" onPress={() => void users.refetch()} />
      </Centered>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerRight: () => <HeaderButton label="Add" accessibilityLabel="Add a user" onPress={() => router.push('/admin/users/new' as Href)} /> }} />
      {list.length > 0 && (
        <View style={[styles.top, { backgroundColor: t.surface, borderColor: t.border }]}>
          <TextInput
            accessibilityLabel="Filter users"
            placeholder="Filter users"
            placeholderTextColor={t.faint}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            style={[styles.search, { color: t.text, backgroundColor: t.surface2 }]}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label={`All ${counts.all}`} active={shownFilter === 'all'} onPress={() => setFilter('all')} />
            <Chip label={`Admins ${counts.admins}`} active={shownFilter === 'admins'} onPress={() => setFilter('admins')} />
            <Chip label={`Members ${counts.members}`} active={shownFilter === 'members'} onPress={() => setFilter('members')} />
            {counts.disabled > 0 && <Chip label={`Disabled ${counts.disabled}`} active={shownFilter === 'disabled'} onPress={() => setFilter('disabled')} />}
          </ScrollView>
        </View>
      )}
      {users.error ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <ErrorText>{errorText(users.error)}</ErrorText>
        </View>
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(u) => String(u.id)}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={users.isRefetching} onRefresh={() => void users.refetch()} tintColor={t.primary} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: t.text }]}>{list.length ? 'No users match.' : 'No users yet'}</Text>
            {!list.length && <Text style={[styles.emptyText, { color: t.muted }]}>Add a user to give someone their own inbox and sign-in.</Text>}
          </View>
        }
        ListFooterComponent={
          list.length ? <Text style={[styles.footer, { color: t.faint }]}>People who can sign in. Each person sees only the inboxes they&apos;re a member of.</Text> : undefined
        }
        contentContainerStyle={{ paddingBottom: 24 + insets.bottom }}
      />
    </View>
  );
}

function UserRow({ user, isMe }: { user: AdminUser; isMe: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${user.name || user.email}, ${roleLabel(user.role)}${user.status === 'disabled' ? ', disabled' : ''}`}
      onPress={() => router.push(`/admin/users/${user.id}` as Href)}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.surface2 : t.bg }]}
    >
      <View style={[styles.avatar, { backgroundColor: avatarColor(user.email) }]}>
        <Text style={styles.avatarText}>{initials({ name: user.name, address: user.email })}</Text>
      </View>
      <View style={styles.rowText}>
        <View style={styles.nameLine}>
          <Text numberOfLines={1} style={[styles.name, { color: t.text }]}>
            {user.name || user.email}
            {isMe ? <Text style={{ color: t.faint, fontWeight: '400' }}> (you)</Text> : null}
          </Text>
          {user.role !== 'member' && <Badge label={roleLabel(user.role)} tone={user.role === 'owner' ? 'primary' : 'neutral'} />}
          {user.status === 'disabled' && <Badge label="Disabled" tone="bad" />}
        </View>
        <Text numberOfLines={1} style={[styles.detail, { color: t.muted }]}>
          {user.email}
        </Text>
        <Text numberOfLines={1} style={[styles.detail, { color: t.faint }]}>
          {inboxesLabel(user)} · {lastSignIn(user)}
          {user.totpEnabled ? ' · two-factor on' : ''}
        </Text>
      </View>
      <Text style={[styles.chevron, { color: t.faint }]}>›</Text>
    </Pressable>
  );
}

function HeaderButton({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} hitSlop={10}>
      <Text style={[styles.headerButton, { color: t.primary }]}>{label}</Text>
    </Pressable>
  );
}

function Separator() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginLeft: 16 + AVATAR + 12 }} />;
}

const styles = StyleSheet.create({
  top: { paddingTop: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  search: { height: 40, borderRadius: 10, paddingHorizontal: 12, fontSize: 15, marginHorizontal: 12 },
  chips: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  rowText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  detail: { fontSize: 13 },
  chevron: { fontSize: 22 },
  headerButton: { fontSize: 16, fontWeight: '600' },
  empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 24, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: '600' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  footer: { fontSize: 12.5, lineHeight: 17, padding: 16, textAlign: 'center' },
});
