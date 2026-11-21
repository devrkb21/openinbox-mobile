// The thread list: a view (Inbox, Starred, Sent, …) of all mailboxes or one, with search.
// Rows can be swiped away, starred, or long-pressed to act on several at once.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router, Stack } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import type { ThreadAction, ThreadSummary, View as MailView } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { Disconnected } from '@/components/Disconnected';
import { ROW_TEXT_INSET, ThreadRow } from '@/components/ThreadRow';
import { useToast } from '@/components/Toast';
import { Centered, Chip, ErrorText } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import {
  canTrash,
  findThreads,
  leavesView,
  moveAction,
  movedMessage,
  putBack,
  undoMoves,
  updateThreads,
  type Move,
  type MoveAction,
  type Taken,
  type ThreadData,
  type ThreadPages,
} from '@/lib/thread-list';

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

// Rows below one that was swiped away slide up instead of jumping.
const ROW_MOVE = LinearTransition.duration(200);

export default function Inbox() {
  const { api, active, ready, disconnected } = useAccounts();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<MailView>('inbox');
  const [mailbox, setMailbox] = useState<number | 'all'>('all');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<number[]>([]);

  const account = active?.id;
  const listKey = useMemo(() => (search ? ['search', account, search, mailbox] : ['threads', account, view, mailbox]), [search, account, view, mailbox]);
  const boxes = useQuery({ queryKey: ['mailboxes', account], queryFn: () => api!.mailboxes(), enabled: !!api });
  const list = useInfiniteQuery({
    queryKey: ['threads', account, view, mailbox],
    queryFn: ({ pageParam }) => api!.threads({ view, mailbox, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: !!api && !search,
    // New mail shows up without pulling down, and a phone disconnected in OpenInbox finds out.
    refetchInterval: 30_000,
  });
  const found = useQuery({ queryKey: ['search', account, search, mailbox], queryFn: () => api!.search(search, mailbox), enabled: !!api && !!search });

  const threads = useMemo(() => (search ? (found.data ?? []) : (list.data?.pages.flatMap((p) => p.threads) ?? [])), [search, found.data, list.data]);
  const loading = search ? found.isLoading : list.isLoading;
  const error = (search ? found.error : list.error) as Error | null;

  // Ids that dropped out of the list (moved elsewhere, refreshed away) don't count.
  const picked = useMemo(() => threads.filter((x) => selected.includes(x.id)), [threads, selected]);
  const pickedIds = useMemo(() => new Set(picked.map((x) => x.id)), [picked]);
  const selecting = picked.length > 0;
  const actions = useThreadActions(listKey);

  const select = useCallback(
    (thread: ThreadSummary) => {
      if (!selecting) {
        haptics.select();
        setSelected([thread.id]);
        return;
      }
      setSelected((s) => (s.includes(thread.id) ? s.filter((id) => id !== thread.id) : [...s, thread.id]));
    },
    [selecting],
  );
  const open = useCallback(
    (thread: ThreadSummary) => {
      if (selecting) select(thread);
      else router.push({ pathname: '/thread/[id]', params: { id: String(thread.id) } });
    },
    [selecting, select],
  );
  const star = useCallback(
    (thread: ThreadSummary) => {
      haptics.tap();
      void actions.change([thread], thread.starred ? 'unstar' : 'star');
    },
    [actions],
  );
  // Search results are spread over every folder but spam and trash, like All mail.
  const listView: MailView = search ? 'allmail' : view;
  const swipe = useCallback(
    (thread: ThreadSummary, action: MoveAction) => {
      void actions.move([thread], action);
      return leavesView(listView, action);
    },
    [actions, listView],
  );
  const bulk = (action: ThreadAction) => {
    haptics.tap();
    setSelected([]);
    if (action === 'archive' || action === 'inbox' || action === 'trash') void actions.move(picked, action);
    else void actions.change(picked, action);
  };

  // Android's back button leaves selection first.
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected([]);
      return true;
    });
    return () => sub.remove();
  }, [selecting]);

  const renderItem = useCallback(
    ({ item }: { item: ThreadSummary }) => (
      <ThreadRow thread={item} view={listView} selected={pickedIds.has(item.id)} selecting={selecting} onPress={open} onSelect={select} onStar={star} onSwipe={swipe} />
    ),
    [listView, pickedIds, selecting, open, select, star, swipe],
  );

  if (!ready) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (!api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;

  const bulkMove = moveAction(listView);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen
        options={{
          title: selecting ? `${picked.length} selected` : search ? 'Search' : (VIEW_LABELS.find(([v]) => v === view)?.[1] ?? 'Mail'),
          headerLeft: selecting
            ? () => (
                <Pressable accessibilityRole="button" accessibilityLabel="Cancel selection" onPress={() => setSelected([])} hitSlop={10}>
                  <Text style={[styles.headerButton, { color: t.primary }]}>Cancel</Text>
                </Pressable>
              )
            : undefined,
          headerRight: selecting
            ? () => null
            : () => (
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
            if (!v) {
              setSearch('');
              setSelected([]);
            }
          }}
          onSubmitEditing={() => {
            setSearch(query.trim());
            setSelected([]);
          }}
          returnKeyType="search"
          style={[styles.search, { color: t.text, backgroundColor: t.surface2 }]}
        />
      </View>
      {!search && (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {VIEW_LABELS.map(([v, label]) => (
              <Chip
                key={v}
                label={label}
                active={view === v}
                onPress={() => {
                  setView(v);
                  setSelected([]);
                }}
              />
            ))}
          </ScrollView>
          {(boxes.data?.length ?? 0) > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { paddingTop: 0 }]}>
              <Chip
                label="All inboxes"
                active={mailbox === 'all'}
                onPress={() => {
                  setMailbox('all');
                  setSelected([]);
                }}
              />
              {boxes.data!.map((b) => (
                <Chip
                  key={b.id}
                  label={b.address}
                  active={mailbox === b.id}
                  onPress={() => {
                    setMailbox(b.id);
                    setSelected([]);
                  }}
                />
              ))}
            </ScrollView>
          )}
        </View>
      )}
      {error ? (
        <View style={{ padding: 16 }}>
          <ErrorText>{error instanceof ApiError ? error.message : String(error)}</ErrorText>
        </View>
      ) : null}
      <Animated.FlatList
        data={threads}
        extraData={selected}
        keyExtractor={(x) => String(x.id)}
        renderItem={renderItem}
        itemLayoutAnimation={ROW_MOVE}
        ItemSeparatorComponent={Separator}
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
      {selecting ? (
        <View style={[styles.bar, { backgroundColor: t.surface, borderColor: t.border, paddingBottom: 10 + insets.bottom }]}>
          <BarButton label={bulkMove === 'inbox' ? 'To inbox' : 'Archive'} onPress={() => bulk(bulkMove)} />
          {canTrash(listView) && <BarButton label="Delete" danger onPress={() => bulk('trash')} />}
          {picked.some((x) => x.unreadCount > 0) ? <BarButton label="Mark read" onPress={() => bulk('read')} /> : <BarButton label="Mark unread" onPress={() => bulk('unread')} />}
          {picked.every((x) => x.starred) ? <BarButton label="Unstar" onPress={() => bulk('unstar')} /> : <BarButton label="Star" onPress={() => bulk('star')} />}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Write a message"
          onPress={() => router.push('/compose')}
          style={({ pressed }) => [styles.fab, { backgroundColor: t.primary, bottom: 24 + insets.bottom, opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={styles.fabText}>Write</Text>
        </Pressable>
      )}
    </View>
  );
}

// Thread actions from the list: shown in every loaded list at once, then sent to the server.
// `listKey` is the list on screen, where Undo puts rows back.
function useThreadActions(listKey: readonly unknown[]) {
  const { api, active } = useAccounts();
  const qc = useQueryClient();
  const toast = useToast();
  // Actions on their way to the server. The lists are refetched once none is left, so a refresh
  // in between doesn't bring back a row that's about to go.
  const pending = useRef(0);
  const account = active?.id;

  return useMemo(() => {
    const lists = { threads: ['threads', account], search: ['search', account] };

    // Stops refreshes in flight, which would overwrite what's shown with older data.
    const cancel = () => Promise.all([qc.cancelQueries({ queryKey: lists.threads }), qc.cancelQueries({ queryKey: lists.search })]);

    const show = (ids: number[], action: ThreadAction) => {
      for (const [key, data] of qc.getQueriesData<ThreadPages>({ queryKey: lists.threads })) {
        qc.setQueryData(key, updateThreads(data, key[2] as MailView, ids, action));
      }
      for (const [key, data] of qc.getQueriesData<ThreadSummary[]>({ queryKey: lists.search })) {
        qc.setQueryData(key, updateThreads(data, 'allmail', ids, action));
      }
    };

    // Resolves to whether the server took it. On failure the error is shown, and the refetch
    // brings back what the server has.
    const send = async (moves: Move[]): Promise<boolean> => {
      pending.current += 1;
      try {
        for (const m of moves) await api!.act(m.ids, m.action, m.until);
        return true;
      } catch (e) {
        toast.show(e instanceof ApiError ? e.message : String(e));
        return false;
      } finally {
        pending.current -= 1;
        if (pending.current === 0) {
          qc.invalidateQueries({ queryKey: lists.threads });
          qc.invalidateQueries({ queryKey: lists.search });
          qc.invalidateQueries({ queryKey: ['thread', account] });
        }
      }
    };

    // Read, unread, star, unstar: no Undo, they're one tap to reverse.
    const change = async (threads: ThreadSummary[], action: ThreadAction) => {
      const ids = threads.map((x) => x.id);
      await cancel();
      show(ids, action);
      return send([{ action, ids }]);
    };

    const undo = async (sent: Promise<boolean>, taken: Taken[], moves: Move[]) => {
      // After the move itself, or the server could get them the wrong way round.
      if (!(await sent)) return;
      await cancel();
      qc.setQueryData<ThreadData>(listKey, (data) => putBack(data, taken));
      for (const m of moves) show(m.ids, m.action);
      await send(moves);
    };

    // Archive, back to the inbox, or delete, with Undo.
    const move = async (threads: ThreadSummary[], action: MoveAction) => {
      const ids = threads.map((x) => x.id);
      await cancel();
      const taken = findThreads(qc.getQueryData<ThreadData>(listKey), ids);
      show(ids, action);
      const sent = send([{ action, ids }]);
      toast.show(movedMessage(action, ids.length), { label: 'Undo', onPress: () => void undo(sent, taken, undoMoves(threads)) });
      return sent;
    };

    return { change, move };
  }, [api, account, qc, toast, listKey]);
}

function Separator() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginLeft: ROW_TEXT_INSET }} />;
}

function BarButton({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.barButton, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: danger ? t.danger : t.primary, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '700' },
  headerButton: { fontSize: 16, fontWeight: '600' },
  searchRow: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  search: { height: 40, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  chips: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  empty: { textAlign: 'center', marginTop: 48, fontSize: 15 },
  fab: { position: 'absolute', right: 20, height: 52, paddingHorizontal: 22, borderRadius: 26, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  fabText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  barButton: { minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
});
