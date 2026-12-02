// Users: the people who can sign in, with their role, two-factor and last sign-in, filtered by name
// or role. Mirrors the web app's Admin → Users page (GET /users).
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, CircleAlert, Plus, Search, SearchX, Users as UsersIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listUsers, peopleKeys, type AdminUser } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { useMe } from '@/accounts/useMe';
import { AdminGate } from '@/components/AdminGate';
import { errorText, filterUsers, inboxesLabel, lastSignIn, plural, roleLabel, userCounts, type UserFilter } from '@/lib/admin-people';
import { useTheme } from '@/lib/theme';
import { AppBar, Avatar, Badge, Button, Chip, EmptyState, ErrorState, font, Icon, IconButton, ListSkeleton, radius, space, Tap, Txt, type } from '@/ui';

const AVATAR = 40;

export default function UsersScreen() {
  return (
    <AdminGate>
      <Users />
    </AdminGate>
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

  const last = shown.length - 1;
  const renderItem = useCallback(
    ({ item, index }: { item: AdminUser; index: number }) => <UserRow user={item} isMe={item.id === meId} first={index === 0} last={index === last} />,
    [meId, last],
  );

  const add = () => router.push('/admin/users/new' as Href);
  // The filter band under the bar carries the hairline when it's there.
  const bar = (
    <AppBar
      title="Users"
      subtitle={list.length ? plural(list.length, 'person', 'people') : undefined}
      border={!list.length}
      right={<IconButton icon={Plus} label="Add a user" onPress={add} />}
    />
  );

  if (users.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <View style={styles.page}>
          <View style={[styles.cardFirst, styles.cardLast, { backgroundColor: t.surface, overflow: 'hidden' }]}>
            <ListSkeleton rows={6} />
          </View>
        </View>
      </View>
    );
  }
  if (users.error && !users.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <View style={styles.center}>
          <ErrorState message={errorText(users.error)} onRetry={() => void users.refetch()} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {bar}
      {list.length > 0 && (
        <View style={{ backgroundColor: t.surface, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <View style={[styles.search, { backgroundColor: t.surface2 }]}>
            <Icon icon={Search} size={18} color={t.faint} />
            <TextInput
              accessibilityLabel="Filter users"
              placeholder="Filter users"
              placeholderTextColor={t.faint}
              selectionColor={t.primary}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              style={[styles.searchInput, { color: t.text }]}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
            <Chip label="All" count={counts.all} active={shownFilter === 'all'} onPress={() => setFilter('all')} />
            <Chip label="Admins" count={counts.admins} active={shownFilter === 'admins'} onPress={() => setFilter('admins')} />
            <Chip label="Members" count={counts.members} active={shownFilter === 'members'} onPress={() => setFilter('members')} />
            {counts.disabled > 0 && <Chip label="Disabled" count={counts.disabled} active={shownFilter === 'disabled'} onPress={() => setFilter('disabled')} />}
          </ScrollView>
        </View>
      )}
      {users.error ? (
        <View style={[styles.notice, { backgroundColor: t.dangerSoft }]}>
          <Icon icon={CircleAlert} size={18} color={t.danger} />
          <Txt accessibilityRole="alert" variant="callout" color={t.danger} style={{ flex: 1 }}>
            {errorText(users.error)}
          </Txt>
        </View>
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(u) => String(u.id)}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={users.isRefetching} onRefresh={() => void users.refetch()} tintColor={t.primary} />}
        ListEmptyComponent={
          list.length ? (
            <EmptyState icon={SearchX} title="No users match." />
          ) : (
            <EmptyState icon={UsersIcon} title="No users yet" text="Add a user to give someone their own inbox and sign-in." action={<Button title="Add a user" icon={Plus} onPress={add} />} />
          )
        }
        ListFooterComponent={
          list.length ? (
            <Txt variant="caption" color={t.faint} align="center" style={styles.footer}>
              People who can sign in. Each person sees only the inboxes they&apos;re a member of.
            </Txt>
          ) : undefined
        }
        contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
      />
    </View>
  );
}

// A row of the list, drawn as part of one rounded card.
function UserRow({ user, isMe, first, last }: { user: AdminUser; isMe: boolean; first: boolean; last: boolean }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.surface, overflow: 'hidden' }, first && styles.cardFirst, last && styles.cardLast]}>
      {first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: space.lg + AVATAR + space.md }} />}
      <Tap
      accessibilityRole="button"
      accessibilityLabel={`${user.name || user.email}, ${roleLabel(user.role)}${user.status === 'disabled' ? ', disabled' : ''}`}
      onPress={() => router.push(`/admin/users/${user.id}` as Href)}
      scale={1}
      highlight={t.surface2}
    >
      <View style={styles.row}>
        <Avatar person={{ name: user.name, email: user.email }} size={AVATAR} />
        <View style={styles.rowText}>
          <View style={styles.nameLine}>
            <Txt variant="body" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
              {user.name || user.email}
              {isMe ? <Txt color={t.faint}> (you)</Txt> : null}
            </Txt>
            {user.role !== 'member' && <Badge label={roleLabel(user.role)} tone={user.role === 'owner' ? 'primary' : 'neutral'} />}
            {user.status === 'disabled' && <Badge label="Disabled" tone="bad" />}
          </View>
          <Txt variant="callout" color={t.muted} numberOfLines={1}>
            {user.email}
          </Txt>
          <Txt variant="caption" color={t.faint} numberOfLines={1}>
            {/* Their one inbox is usually their sign-in address: don't say it twice. */}
            {inboxesLabel(user) === user.email ? '' : `${inboxesLabel(user)} · `}
            {lastSignIn(user)}
            {user.totpEnabled ? ' · two-factor on' : ''}
          </Txt>
        </View>
        <Icon icon={ChevronRight} size={18} color={t.faint} />
      </View>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  cardFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  cardLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 44, marginHorizontal: space.lg, marginTop: space.xs, paddingHorizontal: space.md, borderRadius: radius.md },
  // The size comes from the type scale; a text input can't be a Txt.
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: type.body.fontSize, paddingVertical: 0 },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, marginTop: space.lg, padding: space.md, borderRadius: radius.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  rowText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.lg },
});
