// The mail list: a view (Inbox, Starred, Sent, …) of all mailboxes or one, grouped by day, with
// search and quick filters. Rows can be swiped away, starred, or long-pressed to act on several at
// once. The avatar at the top opens the drawer, where accounts, mailboxes and views are picked.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  interpolate,
  LayoutAnimationConfig,
  LinearTransition,
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Archive, CheckCheck, CircleAlert, Clock, FileText, Inbox, ListFilter, Mail, MailCheck, MailOpen, Paperclip, PenLine, Search, SearchX, Send, ShieldAlert, Star, StarOff, Trash2, X } from 'lucide-react-native';
import { ApiError } from '@/api/client';
import type { ThreadAction, ThreadSummary, View as MailView } from '@/api/types';
import type { Account } from '@/accounts/accounts';
import { useAccounts } from '@/accounts/AccountProvider';
import { Disconnected } from '@/components/Disconnected';
import { MailDrawer } from '@/components/MailDrawer';
import { ThreadRow } from '@/components/ThreadRow';
import { useToast } from '@/components/Toast';
import { UpdateNotice } from '@/components/UpdateNotice';
import { confirm } from '@/lib/confirm';
import { useSettings } from '@/lib/settings';
import { haptics } from '@/lib/haptics';
import {
  emptyMessage,
  filteredEmptyTitle,
  filtersFor,
  filterThreads,
  groupsByDay,
  listCaption,
  listItems,
  mailboxLabel,
  noResultsTitle,
  toggleFilter,
  unreadLabel,
  VIEW_TITLES,
  type ListItem,
  type QuickFilter,
} from '@/lib/mail-list';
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
  type SwipeAction,
  type Taken,
  type ThreadData,
  type ThreadPages,
} from '@/lib/thread-list';
import { AppBar, APP_BAR_HEIGHT, Avatar, Button, Chip, EmptyState, ErrorState, font, HIT, Icon, IconButton, ListSkeleton, motion, radius, shadow, space, Tap, Txt, type LucideIcon } from '@/ui';

const FILTERS: Record<QuickFilter, { label: string; icon: LucideIcon }> = {
  unread: { label: 'Unread', icon: Mail },
  attachments: { label: 'Attachments', icon: Paperclip },
  starred: { label: 'Starred', icon: Star },
};

const EMPTY_ICONS: Record<MailView, LucideIcon> = {
  inbox: MailCheck,
  starred: Star,
  snoozed: Clock,
  sent: Send,
  drafts: FileText,
  archive: Archive,
  allmail: Mail,
  spam: ShieldAlert,
  trash: Trash2,
};

// Built once: a layout animation made while rendering is rebuilt on every render.
// Rows below one that was swiped away slide up instead of jumping.
const ROW_MOVE = LinearTransition.duration(200);
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const BAR_IN = FadeInDown.duration(180);
const BAR_OUT = FadeOutDown.duration(140);
const FAB_IN = FadeIn.duration(motion.fast);
const FAB_OUT = FadeOut.duration(100);
// Starts fast and settles: right for something answering a scroll.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const FAB = 56;
const FAB_ICON = 22;
const FAB_PAD = (FAB - FAB_ICON) / 2;

export default function InboxScreen() {
  const { api, active, ready, disconnected, switchTo } = useAccounts();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<MailView>('inbox');
  // The mailbox picked, and for which account: another account's mailboxes are other mailboxes.
  const [box, setBox] = useState<{ account: string | undefined; id: number | 'all' }>({ account: undefined, id: 'all' });
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const { settings } = useSettings();
  const [selected, setSelectedIds] = useState<number[]>([]);
  // "Select all" with more conversations than are loaded: the action goes to the whole view.
  const [wholeView, setWholeView] = useState(false);
  const [working, setWorking] = useState(false);
  const setSelected = useCallback((next: number[] | ((s: number[]) => number[])) => {
    setWholeView(false);
    setSelectedIds(next);
  }, []);
  const [filters, setFilters] = useState<QuickFilter[]>([]);
  const [drawer, setDrawer] = useState(false);
  // Pulled down by hand. The refetch every 30 seconds shows no spinner.
  const [refreshing, setRefreshing] = useState(false);

  // How far the list is scrolled, and whether it's on its way down: the bar at the top gets a
  // line under it, and the compose button shrinks to its icon.
  const scrollY = useSharedValue(0);
  const goingDown = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    const y = e.contentOffset.y;
    const moved = y - scrollY.get();
    scrollY.set(y);
    if (y <= 8) goingDown.set(0);
    else if (moved > 2) goingDown.set(1);
    else if (moved < -2) goingDown.set(0);
  });

  const account = active?.id;
  const mailbox = box.account === account ? box.id : 'all';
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

  // Search results are spread over every folder but spam and trash, like All mail.
  const listView: MailView = search ? 'allmail' : view;
  const threads = useMemo(() => (search ? (found.data ?? []) : (list.data?.pages.flatMap((p) => p.threads) ?? [])), [search, found.data, list.data]);
  const loading = search ? found.isLoading : list.isLoading;
  const error = (search ? found.error : list.error) as Error | null;
  const more = !search && !!list.hasNextPage;

  // The quick filters work on the conversations already on the phone.
  const on = useMemo(() => filters.filter((f) => filtersFor(listView).includes(f)), [filters, listView]);
  const shown = useMemo(() => filterThreads(threads, on), [threads, on]);
  const items = useMemo(() => listItems(shown, groupsByDay(listView)), [shown, listView]);

  // Ids that dropped out of the list (moved elsewhere, refreshed away, filtered out) don't count.
  const picked = useMemo(() => shown.filter((x) => selected.includes(x.id)), [shown, selected]);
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
    [selecting, setSelected],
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
  const swipe = useCallback(
    (thread: ThreadSummary, action: SwipeAction) => {
      if (action === 'archive' || action === 'inbox' || action === 'trash') void actions.move([thread], action);
      else {
        haptics.tap();
        void actions.change([thread], action);
      }
      return leavesView(listView, action);
    },
    [actions, listView],
  );
  // Everything in the view is selected only when nothing narrows the list on the phone.
  const canSelectWhole = !search && on.length === 0;
  const selectAll = () => {
    haptics.select();
    setSelectedIds(shown.map((x) => x.id));
    setWholeView(canSelectWhole && more);
  };
  // An action the server does to the whole view, or a deletion for good: no Undo, so it waits
  // for the server and then reloads the lists.
  const runOnServer = async (work: () => Promise<number>, done: (count: number) => string) => {
    setWorking(true);
    try {
      const count = await work();
      haptics.success();
      toast.show(done(count));
    } catch (e) {
      haptics.warning();
      toast.show(e instanceof ApiError && e.status === 404 ? "This OpenInbox can't do that yet. Update it and try again." : e instanceof ApiError ? e.message : "Can't reach the server. Try again.");
    } finally {
      setWorking(false);
      setSelected([]);
      void qc.invalidateQueries({ queryKey: ['threads'] });
    }
  };
  const deleteForever = async () => {
    const all = wholeView;
    const ids = picked.map((x) => x.id);
    const n = all ? `all conversations in ${VIEW_TITLES[listView]}` : ids.length === 1 ? 'this conversation' : `these ${ids.length} conversations`;
    if (!(await confirm('Delete forever?', `This deletes ${n} for good. It can't be undone.`, 'Delete forever', true))) return;
    await runOnServer(
      async () => (all ? api!.actOnView({ view: listView, mailbox, action: 'delete' }) : (await api!.act(ids, 'delete')).count),
      (count) => `${count} deleted forever`,
    );
  };
  const emptyView = async () => {
    const name = VIEW_TITLES[listView];
    if (!(await confirm(`Empty ${name}?`, `Every conversation in ${name} is deleted for good. It can't be undone.`, `Empty ${name}`, true))) return;
    await runOnServer(
      () => api!.actOnView({ view: listView, mailbox, action: 'delete' }),
      (count) => `${name} emptied: ${count} deleted`,
    );
  };
  const bulk = (action: ThreadAction) => {
    haptics.tap();
    if (wholeView) {
      void runOnServer(
        () => api!.actOnView({ view: listView, mailbox, action }),
        (count) => `Done for ${count} conversations`,
      );
      return;
    }
    setSelected([]);
    if (action === 'archive' || action === 'inbox' || action === 'trash') void actions.move(picked, action);
    else void actions.change(picked, action);
  };

  // A new list starts at its top, with the compose button at full size.
  const toTop = () => {
    scrollY.set(0);
    goingDown.set(0);
  };
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const openDrawer = () => {
    haptics.select();
    setDrawer(true);
  };
  const clearSearch = () => {
    setQuery('');
    setSearch('');
    setSelected([]);
    toTop();
  };
  const pickView = (next: MailView) => {
    setView(next);
    clearSearch();
  };
  const pickMailbox = (id: number | 'all') => {
    setBox({ account, id });
    setSelected([]);
    toTop();
  };
  const pickAccount = (id: string) => {
    if (id === account) return;
    setView('inbox');
    setFilters([]);
    clearSearch();
    void switchTo(id);
  };
  const toggle = (filter: QuickFilter) => {
    haptics.select();
    setFilters((f) => toggleFilter(f, filter));
    setSelected([]);
  };
  const refetch = () => (search ? found.refetch() : list.refetch());
  const pull = async () => {
    setRefreshing(true);
    try {
      // Shown for a moment at least: Android leaves the spinner on screen when it's told to stop
      // right after it started. And never for long: a refetch that hangs doesn't hold it.
      await Promise.race([Promise.all([refetch(), wait(500)]), wait(15_000)]);
    } catch {
      // The list shows what went wrong.
    } finally {
      setRefreshing(false);
    }
  };

  // Android's back button leaves selection first.
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected([]);
      return true;
    });
    return () => sub.remove();
  }, [selecting, setSelected]);

  const renderItem = useCallback(
    ({ item }: { item: ListItem }) =>
      item.kind === 'heading' ? (
        <DayHeading title={item.title} />
      ) : (
        <ThreadRow
          thread={item.thread}
          view={listView}
          time={item.time}
          divider={item.divider}
          selected={pickedIds.has(item.thread.id)}
          selecting={selecting}
          onPress={open}
          onSelect={select}
          onStar={star}
          onSwipe={swipe}
          swipeRight={settings.swipeRight}
          swipeLeft={settings.swipeLeft}
        />
      ),
    [listView, pickedIds, selecting, open, select, star, swipe, settings.swipeRight, settings.swipeLeft],
  );

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: t.surface, paddingTop: insets.top + APP_BAR_HEIGHT }}>
        <ListSkeleton />
      </View>
    );
  }
  if (!api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;

  const bulkMove = moveAction(listView);
  const problem = error ? (error instanceof ApiError ? error.message : "Can't reach the server. Check your connection and try again.") : '';
  const caption = listCaption({ mailbox: mailboxLabel(mailbox, boxes.data), unread: unreadLabel(threads, more), search });

  const header = (
    <View>
      <View style={styles.title}>
        <Txt variant="display" accessibilityRole="header" numberOfLines={1}>
          {search ? 'Search' : VIEW_TITLES[view]}
        </Txt>
        <Txt variant="caption" color={t.muted} numberOfLines={1}>
          {caption}
        </Txt>
      </View>
      {threads.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.filters}>
          {filtersFor(listView).map((f) => (
            <Chip key={f} label={FILTERS[f].label} icon={FILTERS[f].icon} active={on.includes(f)} onPress={() => toggle(f)} />
          ))}
        </ScrollView>
      ) : null}
      {search ? null : <UpdateNotice />}
      {/* Trash and Spam can be emptied in one go; nothing else deletes for good. */}
      {(listView === 'trash' || listView === 'spam') && !search && threads.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, marginBottom: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: t.surface2 }}>
          <Txt variant="caption" color={t.muted} style={{ flex: 1 }}>
            {listView === 'trash' ? 'Conversations stay in Trash until you delete them for good.' : 'Spam can be deleted for good in one go.'}
          </Txt>
          <Button title={`Empty ${VIEW_TITLES[listView]}`} kind="dangerSoft" size="sm" loading={working} onPress={() => void emptyView()} />
        </View>
      ) : null}
      {/* Mail from the last visit is still shown: the problem goes above it rather than instead. */}
      {error && threads.length > 0 ? <Notice message={problem} onRetry={() => void refetch()} /> : null}
    </View>
  );

  const empty = loading ? (
    <ListSkeleton />
  ) : threads.length > 0 ? (
    <EmptyState icon={ListFilter} title={filteredEmptyTitle(on)} action={<Button title="Clear filters" kind="secondary" size="md" onPress={() => setFilters([])} />} />
  ) : error ? (
    <ErrorState message={problem} onRetry={() => void refetch()} />
  ) : search ? (
    <EmptyState icon={SearchX} title={noResultsTitle(search)} text="Check the spelling, or try fewer words." />
  ) : (
    <EmptyState icon={EMPTY_ICONS[view]} tone={view === 'inbox' ? 'primary' : 'neutral'} {...emptyMessage(view)} />
  );

  const footer = list.isFetchingNextPage ? (
    <ActivityIndicator style={styles.footer} color={t.primary} />
  ) : on.length > 0 && more ? (
    // A filter can leave too few rows to scroll to the end of, which is what loads older mail.
    <View style={styles.footer}>
      <Button title="Load more" kind="ghost" size="md" onPress={() => void list.fetchNextPage()} />
    </View>
  ) : undefined;

  return (
    // The compose button and the bars are there from the start; they only fade when they swap.
    <LayoutAnimationConfig skipEntering>
      <View style={{ flex: 1, backgroundColor: t.surface }}>
        {selecting ? (
          <AppBar
            border
            title={wholeView ? `All in ${VIEW_TITLES[listView]} selected` : `${picked.length} selected`}
            left={<IconButton icon={X} label="Cancel selection" onPress={() => setSelected([])} />}
            right={wholeView || picked.length === shown.length ? undefined : <IconButton icon={CheckCheck} label="Select all" onPress={selectAll} />}
          />
        ) : (
          <TopBar
            account={active}
            query={query}
            scrollY={scrollY}
            onMenu={openDrawer}
            onQuery={(v) => {
              setQuery(v);
              if (!v) clearSearch();
            }}
            onSubmit={() => {
              setSearch(query.trim());
              setSelected([]);
              toTop();
            }}
            onClear={clearSearch}
          />
        )}
        <Animated.FlatList
          // Another list starts at its top.
          key={listKey.join('|')}
          data={items}
          extraData={selected}
          keyExtractor={(x) => x.key}
          renderItem={renderItem}
          itemLayoutAnimation={ROW_MOVE}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void pull()} tintColor={t.primary} colors={[t.primary]} progressBackgroundColor={t.surface} />}
          onEndReached={() => more && !list.isFetchingNextPage && list.fetchNextPage()}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={footer}
          contentContainerStyle={{ paddingBottom: 96 + insets.bottom }}
        />
        {selecting ? (
          <Animated.View entering={BAR_IN} exiting={BAR_OUT} style={[styles.bar, { backgroundColor: t.surface, borderTopColor: t.border, paddingBottom: insets.bottom }]}>
            <BarAction icon={bulkMove === 'inbox' ? Inbox : Archive} label={bulkMove === 'inbox' ? 'To inbox' : 'Archive'} onPress={() => bulk(bulkMove)} />
            {canTrash(listView) ? <BarAction icon={Trash2} label="Delete" danger onPress={() => bulk('trash')} /> : null}
            {listView === 'trash' || listView === 'spam' ? <BarAction icon={Trash2} label="Delete forever" danger onPress={() => void deleteForever()} /> : null}
            {picked.some((x) => x.unreadCount > 0) ? <BarAction icon={MailOpen} label="Mark read" onPress={() => bulk('read')} /> : <BarAction icon={Mail} label="Mark unread" onPress={() => bulk('unread')} />}
            {picked.every((x) => x.starred) ? <BarAction icon={StarOff} label="Unstar" onPress={() => bulk('unstar')} /> : <BarAction icon={Star} label="Star" onPress={() => bulk('star')} />}
          </Animated.View>
        ) : (
          <Animated.View entering={FAB_IN} exiting={FAB_OUT} style={[styles.compose, { bottom: space.xl + insets.bottom }]}>
            <ComposeButton small={goingDown} />
          </Animated.View>
        )}
        <MailDrawer open={drawer} onClose={closeDrawer} view={view} mailbox={mailbox} mailboxes={boxes.data} onView={pickView} onMailbox={pickMailbox} onAccount={pickAccount} />
      </View>
    </LayoutAnimationConfig>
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

// The bar at the top: the account's avatar, which opens the drawer, and the search field. A line
// appears under it once mail scrolls beneath.
function TopBar({
  account,
  query,
  scrollY,
  onMenu,
  onQuery,
  onSubmit,
  onClear,
}: {
  account: Account | null;
  query: string;
  scrollY: SharedValue<number>;
  onMenu: () => void;
  onQuery: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const line = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [0, 16], [0, 1], Extrapolation.CLAMP) }));
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: t.surface }}>
      <View style={styles.top}>
        <Tap accessibilityRole="button" accessibilityLabel="Open menu" accessibilityHint="Accounts, mailboxes and views" onPress={onMenu} scale={0.92} style={styles.menu}>
          <Avatar person={account} size={36} />
        </Tap>
        <View style={[styles.search, { backgroundColor: t.surface2 }]}>
          <Icon icon={Search} size={18} color={t.muted} />
          <TextInput
            accessibilityLabel="Search mail"
            placeholder="Search mail"
            placeholderTextColor={t.faint}
            selectionColor={t.primary}
            value={query}
            onChangeText={onQuery}
            onSubmitEditing={onSubmit}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { color: t.text }]}
          />
          {query ? <IconButton icon={X} label="Clear search" size={18} color={t.muted} onPress={onClear} /> : <View style={styles.searchEnd} />}
        </View>
      </View>
      <Animated.View style={[styles.topLine, { backgroundColor: t.border }, line]} />
    </View>
  );
}

function DayHeading({ title }: { title: string }) {
  const t = useTheme();
  return (
    <Txt variant="overline" color={t.faint} accessibilityRole="header" style={styles.heading}>
      {title}
    </Txt>
  );
}

// A problem said above mail that's still shown, with a way to try again.
function Notice({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: t.dangerSoft }]}>
      <Icon icon={CircleAlert} size={18} color={t.danger} />
      <Txt variant="callout" numberOfLines={3} style={styles.fill}>
        {message}
      </Txt>
      <Button title="Try again" kind="ghost" size="sm" onPress={onRetry} />
    </View>
  );
}

// One action on the selected conversations: an icon over a word.
function BarAction({ icon, label, onPress, danger }: { icon: LucideIcon; label: string; onPress: () => void; danger?: boolean }) {
  const t = useTheme();
  return (
    <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} scale={0.94} style={styles.barAction}>
      <Icon icon={icon} size={22} color={danger ? t.danger : t.text} />
      <Txt variant="caption" weight="medium" color={danger ? t.danger : t.muted} numberOfLines={1}>
        {label}
      </Txt>
    </Tap>
  );
}

// The floating button to write a message. It sinks under the finger, and while the list scrolls
// down it shrinks to its icon to stay out of the way of the mail.
function ComposeButton({ small }: { small: SharedValue<number> }) {
  const t = useTheme();
  // Measured, since the word's width depends on the phone's text size. A guess until then.
  const wordWidth = useSharedValue(70);
  const shrink = useDerivedValue(() => withTiming(small.get(), { duration: motion.base, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  // Width is safe to animate here: the button floats, so nothing else is laid out again.
  const pill = useAnimatedStyle(() => ({ width: FAB + (1 - shrink.get()) * (space.sm + wordWidth.get() + space.xl - FAB_PAD) }));
  const word = useAnimatedStyle(() => ({ opacity: 1 - shrink.get() }));
  return (
    <Tap accessibilityRole="button" accessibilityLabel="Compose" haptic onPress={() => router.push('/compose')}>
      <Animated.View style={[styles.fab, { backgroundColor: t.primary }, shadow(2), pill]}>
        {/* Clipped by a view inside: clipping the button itself would cut off its shadow. */}
        <View style={styles.fabClip}>
          <Icon icon={PenLine} size={FAB_ICON} color={t.primaryText} strokeWidth={2} />
          {/* Wide enough for the word at any size of the button, so it's never squeezed. */}
          <View style={styles.fabWord}>
            <Animated.View style={word} onLayout={(e) => wordWidth.set(e.nativeEvent.layout.width)}>
              <Txt variant="body" weight="semibold" color={t.primaryText} numberOfLines={1}>
                Compose
              </Txt>
            </Animated.View>
          </View>
        </View>
      </Animated.View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The avatar's touch target is wider than the avatar, so the bar's own padding is smaller there.
  top: { height: APP_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, paddingRight: space.lg },
  menu: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  search: { flex: 1, height: HIT, flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, paddingLeft: space.md + 2 },
  // 16 keeps a phone's browser from zooming in on the field.
  input: { flex: 1, height: HIT, marginLeft: space.sm, paddingVertical: 0, fontFamily: font.regular, fontSize: 16, outlineWidth: 0 },
  searchEnd: { width: space.md + 2 },
  topLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 1 },
  title: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: 2 },
  filters: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  heading: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, marginTop: space.md, paddingLeft: space.md, paddingRight: space.xs, paddingVertical: space.sm, borderRadius: radius.md },
  footer: { margin: space.lg, alignItems: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: space.sm, borderTopWidth: 1 },
  barAction: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 3 },
  compose: { position: 'absolute', right: space.lg },
  fab: { height: FAB, borderRadius: FAB / 2 },
  fabClip: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: FAB_PAD, borderRadius: FAB / 2, overflow: 'hidden' },
  fabWord: { position: 'absolute', left: FAB_PAD + FAB_ICON + space.sm, top: 0, bottom: 0, width: 320, flexDirection: 'row', alignItems: 'center' },
});
