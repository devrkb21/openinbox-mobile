// The thread list: a view (Inbox, Starred, Sent, …) of all mailboxes or one, with search.
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router, Stack } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import type { ThreadSummary, View as MailView } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { Button, Centered, Chip, ErrorText } from '@/components/ui';
import { participantsLabel, shortDate } from '@/lib/format';
import { useTheme } from '@/lib/theme';

const VIEW_LABELS: [MailView, string][] = [
  ['inbox', 'Inbox'],
  ['starred', 'Starred'],
  ['sent', 'Sent'],
  ['drafts', 'Drafts'],
  ['snoozed', 'Snoozed'],
  ['archive', 'Archive'],
  ['spam', 'Spam'],
  ['trash', 'Trash'],
];

export default function Inbox() {
  const { api, active, ready, remove } = useAccounts();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<MailView>('inbox');
  const [mailbox, setMailbox] = useState<number | 'all'>('all');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');

  const boxes = useQuery({ queryKey: ['mailboxes', active?.id], queryFn: () => api!.mailboxes(), enabled: !!api });
  const list = useInfiniteQuery({
    queryKey: ['threads', active?.id, view, mailbox],
    queryFn: ({ pageParam }) => api!.threads({ view, mailbox, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: !!api && !search,
  });
  const found = useQuery({ queryKey: ['search', active?.id, search, mailbox], queryFn: () => api!.search(search, mailbox), enabled: !!api && !!search });

  const threads = useMemo(() => (search ? (found.data ?? []) : (list.data?.pages.flatMap((p) => p.threads) ?? [])), [search, found.data, list.data]);
  const loading = search ? found.isLoading : list.isLoading;
  const error = (search ? found.error : list.error) as Error | null;

  if (!ready) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (!api) return <Redirect href="/welcome" />;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen
        options={{
          title: search ? 'Search' : (VIEW_LABELS.find(([v]) => v === view)?.[1] ?? 'Mail'),
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Accounts" onPress={() => router.push('/accounts')} hitSlop={10}>
              <View style={[styles.avatar, { backgroundColor: t.primary }]}>
                <Text style={styles.avatarText}>{(active?.name || active?.email || '?').slice(0, 1).toUpperCase()}</Text>
              </View>
            </Pressable>
          ),
        }}
      />
      <View style={[styles.searchRow, { backgroundColor: t.surface, borderColor: t.border }]}>
        <TextInput
          accessibilityLabel="Search mail"
          placeholder="Search mail"
          placeholderTextColor={t.faint}
          value={query}
          onChangeText={(v) => {
            setQuery(v);
            if (!v) setSearch('');
          }}
          onSubmitEditing={() => setSearch(query.trim())}
          returnKeyType="search"
          style={[styles.search, { color: t.text, backgroundColor: t.surface2 }]}
        />
      </View>
      {!search && (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {VIEW_LABELS.map(([v, label]) => (
              <Chip key={v} label={label} active={view === v} onPress={() => setView(v)} />
            ))}
          </ScrollView>
          {(boxes.data?.length ?? 0) > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { paddingTop: 0 }]}>
              <Chip label="All inboxes" active={mailbox === 'all'} onPress={() => setMailbox('all')} />
              {boxes.data!.map((b) => (
                <Chip key={b.id} label={b.address} active={mailbox === b.id} onPress={() => setMailbox(b.id)} />
              ))}
            </ScrollView>
          )}
        </View>
      )}
      {error instanceof ApiError && error.status === 401 ? (
        // The key was removed: the phone was disconnected in OpenInbox, or the API key deleted.
        <View style={{ padding: 16, gap: 12 }}>
          <ErrorText>This phone is no longer connected to {api.server.replace(/^https:\/\//, '')}. It was disconnected in OpenInbox, or its key was removed.</ErrorText>
          <Button title="Connect again" onPress={() => void (active ? remove(active.id) : Promise.resolve()).then(() => router.replace('/welcome'))} />
        </View>
      ) : error ? (
        <View style={{ padding: 16 }}>
          <ErrorText>{error instanceof ApiError ? error.message : String(error)}</ErrorText>
        </View>
      ) : null}
      <FlatList
        data={threads}
        keyExtractor={(x) => String(x.id)}
        renderItem={({ item }) => <ThreadRow thread={item} onPress={() => router.push({ pathname: '/thread/[id]', params: { id: String(item.id) } })} />}
        ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginLeft: 16 }} />}
        refreshControl={<RefreshControl refreshing={search ? found.isRefetching : list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void (search ? found.refetch() : list.refetch())} tintColor={t.primary} />}
        onEndReached={() => !search && list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: 40 }} color={t.primary} />
          ) : error ? undefined : (
            <Text style={[styles.empty, { color: t.muted }]}>{search ? 'Nothing found.' : 'Nothing here.'}</Text>
          )
        }
        ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator style={{ margin: 16 }} color={t.primary} /> : undefined}
        contentContainerStyle={{ paddingBottom: 96 + insets.bottom }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Write a message"
        onPress={() => router.push('/compose')}
        style={({ pressed }) => [styles.fab, { backgroundColor: t.primary, bottom: 24 + insets.bottom, opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={styles.fabText}>Write</Text>
      </Pressable>
    </View>
  );
}

function ThreadRow({ thread, onPress }: { thread: ThreadSummary; onPress: () => void }) {
  const t = useTheme();
  const unread = thread.unreadCount > 0;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.surface2 : t.surface }]}>
      <View style={styles.rowTop}>
        <Text numberOfLines={1} style={[styles.from, { color: t.text, fontWeight: unread ? '700' : '500' }]}>
          {participantsLabel(thread.participants)}
          {thread.messageCount > 1 ? <Text style={{ color: t.muted, fontWeight: '400' }}>{`  ${thread.messageCount}`}</Text> : null}
        </Text>
        <Text style={[styles.date, { color: unread ? t.primary : t.muted }]}>{shortDate(thread.lastMessageAt)}</Text>
      </View>
      <Text numberOfLines={1} style={[styles.subject, { color: t.text, fontWeight: unread ? '600' : '400' }]}>
        {thread.starred ? '★ ' : ''}
        {thread.subject || '(no subject)'}
      </Text>
      <Text numberOfLines={2} style={[styles.snippet, { color: t.muted }]}>
        {thread.hasAttachments ? '📎 ' : ''}
        {thread.snippet}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '700' },
  searchRow: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  search: { height: 40, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  chips: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  row: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  from: { flex: 1, fontSize: 15 },
  date: { fontSize: 12 },
  subject: { fontSize: 14 },
  snippet: { fontSize: 13, lineHeight: 18 },
  empty: { textAlign: 'center', marginTop: 48, fontSize: 15 },
  fab: { position: 'absolute', right: 20, height: 52, paddingHorizontal: 22, borderRadius: 26, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  fabText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
