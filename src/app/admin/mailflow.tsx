// Mail flow: what happened to recent mail, and what needs attention. Sends that failed (with
// Retry), the inbound log, blocked senders and suppressed recipients, under the week's numbers.
// The web app spreads these over its Mail flow and Settings pages; here they share one screen.
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CircleCheck, Mail, MailX, RefreshCw, RotateCw, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  blockSender,
  inboundLog,
  listBlocked,
  listFailures,
  listSuppressions,
  nextBefore,
  overviewStats,
  removeSuppression,
  retryFailure,
  unblockSender,
  type BlockedSender,
  type Failure,
  type InboundEntry,
  type InboundStatus,
  type Suppression,
  type Traffic,
} from '@/api/admin-system';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Row } from '@/components/Rows';
import { useToast } from '@/components/Toast';
import { blockPatternError, capitalize, clock, errorText, failureLine, INBOUND_FILTERS, INBOUND_TONE, timeAgo } from '@/lib/admin-system';
import { fileSize } from '@/lib/base64';
import { confirm, inform } from '@/lib/confirm';
import { fullDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Badge, Button, Chip, EmptyState, ErrorState, Field, IconButton, radius, Skeleton, space, Txt } from '@/ui';

type Tab = 'problems' | 'recent' | 'blocked' | 'suppressed';

type Item = { kind: 'failure'; f: Failure } | { kind: 'inbound'; e: InboundEntry } | { kind: 'blocked'; b: BlockedSender } | { kind: 'suppressed'; s: Suppression };

const keyOf = (x: Item) => (x.kind === 'failure' ? `f${x.f.id}` : x.kind === 'inbound' ? `i${x.e.id}` : x.kind === 'blocked' ? `b${x.b.id}` : `s${x.s.address}`);

export default function MailFlowScreen() {
  return (
    <AdminGate>
      <MailFlow />
    </AdminGate>
  );
}

function MailFlow() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const toast = useToast();
  const { api, active } = useAccounts();
  const acct = active?.id;
  const [tab, setTab] = useState<Tab>('problems');
  const [status, setStatus] = useState<InboundStatus | null>(null);
  const [pattern, setPattern] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // The same query as the admin home, so the numbers are shared.
  const overview = useQuery({ queryKey: ['admin', acct, 'overview'], queryFn: () => overviewStats(api!), enabled: !!api });
  const failures = useQuery({ queryKey: ['admin', acct, 'failures'], queryFn: () => listFailures(api!), enabled: !!api });
  const inbound = useInfiniteQuery({
    queryKey: ['admin', acct, 'mailflow', status ?? 'all'],
    queryFn: ({ pageParam }) => inboundLog(api!, { status, before: pageParam }),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => nextBefore(last),
    enabled: !!api && tab === 'recent',
    refetchInterval: tab === 'recent' ? 30_000 : false,
  });
  const blocked = useQuery({ queryKey: ['admin', acct, 'blocked'], queryFn: () => listBlocked(api!), enabled: !!api && tab === 'blocked' });
  const suppressed = useQuery({ queryKey: ['admin', acct, 'suppressions'], queryFn: () => listSuppressions(api!), enabled: !!api && tab === 'suppressed' });

  const current = tab === 'problems' ? failures : tab === 'recent' ? inbound : tab === 'blocked' ? blocked : suppressed;
  const items: Item[] =
    tab === 'problems'
      ? (failures.data ?? []).map((f) => ({ kind: 'failure', f }))
      : tab === 'recent'
        ? (inbound.data?.pages.flat() ?? []).map((e) => ({ kind: 'inbound', e }))
        : tab === 'blocked'
          ? (blocked.data ?? []).map((b) => ({ kind: 'blocked', b }))
          : (suppressed.data ?? []).map((s) => ({ kind: 'suppressed', s }));

  const invalidate = (...keys: string[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: ['admin', acct, k] }))).catch(() => undefined);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([overview.refetch(), failures.refetch(), tab !== 'problems' ? current.refetch() : null]).catch(() => undefined);
    setRefreshing(false);
  };

  // One change at a time, then a toast and fresh data.
  const act = async (key: string, fn: () => Promise<unknown>, done: string | null, after: string[], action?: { label: string; onPress: () => void }) => {
    if (!api || busy) return false;
    haptics.tap();
    setBusy(key);
    try {
      await fn();
      haptics.success();
      if (done) toast.show(done, action);
      return true;
    } catch (e) {
      haptics.warning();
      toast.show(errorText(e));
      return false;
    } finally {
      await invalidate(...after);
      setBusy(null);
    }
  };

  const retry = (f: Failure) =>
    act(
      `retry:${f.id}`,
      async () => {
        const r = await retryFailure(api!, f.id);
        if (r.status !== 'sent') throw new Error(r.error ?? 'Still failing.');
      },
      'Sent',
      ['failures', 'overview'],
    );

  const block = async () => {
    const p = pattern.trim().toLowerCase();
    const problem = blockPatternError(p);
    setFormError(problem);
    if (problem) return;
    if (await act('block', () => blockSender(api!, p), `Blocked ${p}`, ['blocked'])) setPattern('');
  };

  // A block taken away by mistake comes back with Undo, for the same inboxes.
  const unblock = (b: BlockedSender) =>
    act(`unblock:${b.id}`, () => unblockSender(api!, b.id), `Unblocked ${b.pattern}`, ['blocked'], {
      label: 'Undo',
      onPress: () => {
        if (!api) return;
        haptics.tap();
        blockSender(api, b.pattern, b.mailbox_id)
          .then(() => invalidate('blocked'))
          .catch((e) => toast.show(errorText(e, "That couldn't be undone.")));
      },
    });

  const unsuppress = async (s: Suppression) => {
    const ok = await confirm(`Remove ${s.address}?`, 'OpenInbox sends to this address again. Remove it once whatever made it bounce is fixed.', 'Remove');
    if (ok) await act(`unsuppress:${s.address}`, () => removeSuppression(api!, s.address), 'Removed', ['suppressions']);
  };

  const showEntry = (e: InboundEntry) =>
    inform(
      e.subject || '(no subject)',
      [`From: ${e.from || '–'}`, `To: ${e.to}`, `When: ${fullDate(e.at)}`, `Outcome: ${capitalize(e.status)}`, e.reason ? `Reason: ${e.reason}` : null, `Size: ${fileSize(e.size)}`].filter(Boolean).join('\n'),
    );

  const renderItem = ({ item, index }: { item: Item; index: number }) => {
    const first = index === 0;
    let body: ReactNode;
    if (item.kind === 'failure') body = <FailureRow f={item.f} first={first} busy={busy === `retry:${item.f.id}`} onRetry={() => void retry(item.f)} />;
    else if (item.kind === 'inbound') {
      const e = item.e;
      body = (
        <Row
          first={first}
          label={`${e.from || '–'} → ${e.to}`}
          detail={`${e.subject || '(no subject)'}\n${clock(e.at)} · ${timeAgo(e.at)}${e.reason ? ` · ${e.reason}` : ` · ${fileSize(e.size)}`}`}
          right={<Badge label={capitalize(e.status)} tone={INBOUND_TONE[e.status] ?? 'bad'} />}
          onPress={() => showEntry(e)}
        />
      );
    } else if (item.kind === 'blocked') {
      const b = item.b;
      body = (
        <Row
          first={first}
          label={b.pattern}
          detail={`${b.address ? `For ${b.address}` : 'For every inbox'} · blocked ${timeAgo(b.created_at)}`}
          icon={Ban}
          iconColor={t.muted}
          right={<Button size="sm" kind="secondary" title="Remove" loading={busy === `unblock:${b.id}`} onPress={() => void unblock(b)} />}
        />
      );
    } else {
      const s = item.s;
      body = (
        <Row
          first={first}
          label={s.address}
          detail={`${s.reason} · ${timeAgo(s.created_at)}${s.detail ? ` · ${s.detail}` : ''}`}
          icon={MailX}
          iconColor={t.muted}
          right={<Button size="sm" kind="secondary" title="Remove" loading={busy === `unsuppress:${s.address}`} onPress={() => void unsuppress(s)} />}
        />
      );
    }
    return <Card first={first} last={index === items.length - 1}>{body}</Card>;
  };

  const problems = failures.data?.length ?? 0;
  const tabs: [Tab, string, LucideIcon][] = [
    ['problems', 'Problems', TriangleAlert],
    ['recent', 'Recent mail', Mail],
    ['blocked', 'Blocked', Ban],
    ['suppressed', 'Suppressed', MailX],
  ];

  const header = (
    <View style={styles.header}>
      {overview.data?.stats ? <Stats week={overview.data.stats.week} today={overview.data.stats.today} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
        {tabs.map(([v, label, icon]) => (
          <Chip
            key={v}
            label={label}
            icon={icon}
            count={v === 'problems' ? problems : undefined}
            active={tab === v}
            onPress={() => {
              haptics.select();
              setTab(v);
            }}
          />
        ))}
      </ScrollView>
      {tab === 'recent' ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {INBOUND_FILTERS.map(([v, label]) => (
              <Chip key={label} label={label} active={status === v} onPress={() => setStatus(v)} />
            ))}
          </ScrollView>
          <Note>Deliveries, rejections and spam as mail arrives. Tap an entry for all of it.</Note>
        </>
      ) : tab === 'blocked' ? (
        <View style={styles.form}>
          <Note>Mail from these addresses or @domains is rejected.</Note>
          <Field
            label="Address or domain to block"
            placeholder="spammer@example.com or @example.com"
            value={pattern}
            onChangeText={(v) => {
              setPattern(v);
              setFormError(null);
            }}
            error={formError ?? undefined}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="done"
            onSubmitEditing={() => void block()}
          />
          <Button title="Block" icon={Ban} loading={busy === 'block'} disabled={!pattern.trim()} onPress={() => void block()} />
        </View>
      ) : tab === 'suppressed' ? (
        <Note>Addresses that bounced or marked your mail as spam. Sends to them are skipped, protecting your sender reputation.</Note>
      ) : null}
    </View>
  );

  const empty: { icon: LucideIcon; title: string; text?: string } =
    tab === 'problems'
      ? { icon: CircleCheck, title: 'No problems', text: 'Bounces, complaints, failed sends and unreadable messages would appear here.' }
      : tab === 'recent'
        ? status
          ? { icon: Mail, title: 'Nothing here', text: 'No recent mail with this outcome.' }
          : { icon: Mail, title: 'No mail yet', text: 'Deliveries, rejections and spam show up here as mail arrives.' }
        : tab === 'blocked'
          ? { icon: Ban, title: 'Nobody is blocked.' }
          : { icon: MailX, title: 'None', text: 'Delivery webhooks add addresses here automatically.' };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title="Mail flow" right={<IconButton icon={RefreshCw} label="Refresh" onPress={() => void refresh()} />} />
      <FlatList
        contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
        data={items}
        keyExtractor={keyOf}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={
          current.isLoading ? (
            <RowsSkeleton />
          ) : current.error ? (
            <ErrorState message={errorText(current.error, "This couldn't be loaded.")} onRetry={() => void current.refetch()} />
          ) : (
            <EmptyState icon={empty.icon} title={empty.title} text={empty.text} />
          )
        }
        ListFooterComponent={
          tab === 'recent' && items.length ? (
            inbound.isFetchingNextPage ? (
              <ActivityIndicator style={{ margin: space.lg }} color={t.primary} />
            ) : inbound.hasNextPage ? (
              <Button title="Load more" kind="secondary" style={{ marginTop: space.lg }} onPress={() => void inbound.fetchNextPage()} />
            ) : (
              <Txt variant="caption" color={t.faint} align="center" style={{ padding: space.lg }}>
                {items.length} recent events
              </Txt>
            )
          ) : undefined
        }
        onEndReached={() => tab === 'recent' && inbound.hasNextPage && !inbound.isFetchingNextPage && void inbound.fetchNextPage()}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={t.primary} />}
      />
    </View>
  );
}

// The week's mail, with today's numbers under each.
function Stats({ week, today }: { week: Traffic; today: Traffic }) {
  const t = useTheme();
  const tiles: [string, keyof Traffic][] = [
    ['Received', 'received'],
    ['Sent', 'sent'],
    ['Spam', 'spam'],
    ['Rejected', 'rejected'],
  ];
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="overline" color={t.faint} style={{ paddingHorizontal: space.md }}>
        Last 7 days
      </Txt>
      <View style={[styles.stats, { backgroundColor: t.surface }]}>
        {tiles.map(([label, key], i) => (
          <View
            key={key}
            style={[styles.tile, i > 0 && { borderLeftWidth: 1, borderLeftColor: t.border }]}
            accessible
            accessibilityLabel={`${label}: ${week[key]} in 7 days, ${today[key]} today`}
          >
            <Txt variant="title" numberOfLines={1} adjustsFontSizeToFit>
              {week[key].toLocaleString()}
            </Txt>
            <Txt variant="caption" color={t.muted} numberOfLines={1}>
              {label}
            </Txt>
            <Txt variant="caption" color={t.faint} numberOfLines={1}>
              {today[key].toLocaleString()} today
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

function FailureRow({ f, first, busy, onRetry }: { f: Failure; first: boolean; busy: boolean; onRetry: () => void }) {
  const t = useTheme();
  return (
    <View>
      {first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: space.lg }} />}
      <View style={styles.failure}>
        <View style={styles.failureText}>
          <View style={styles.failureTitle}>
            <Badge label={f.kind === 'failed' ? 'Not sent' : 'Unreadable'} tone={f.kind === 'failed' ? 'bad' : 'warn'} />
            <Txt variant="body" weight="semibold" numberOfLines={2} style={{ flex: 1 }}>
              {f.subject || '(no subject)'}
            </Txt>
          </View>
          <Txt variant="caption" color={t.muted}>
            {failureLine(f)}
          </Txt>
          {f.error ? (
            <Txt variant="caption" color={t.danger}>
              {f.error}
            </Txt>
          ) : null}
          {f.retryAt ? (
            <Txt variant="caption" color={t.muted}>
              Retrying automatically {timeAgo(f.retryAt)}
            </Txt>
          ) : null}
        </View>
        {f.kind === 'failed' ? <Button size="sm" kind="secondary" icon={RotateCw} title="Retry now" loading={busy} onPress={onRetry} /> : null}
      </View>
    </View>
  );
}

// A list row drawn as part of one rounded card, as Section does for a fixed list.
function Card({ first, last, children }: { first: boolean; last: boolean; children: ReactNode }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.surface }, first && styles.cardFirst, last && styles.cardLast]}>{children}</View>;
}

function Note({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <Txt variant="caption" color={t.muted} style={{ paddingHorizontal: space.md }}>
      {children}
    </Txt>
  );
}

// A card of rows, while a tab's list loads.
function RowsSkeleton() {
  const t = useTheme();
  return (
    <View accessibilityLabel="Loading" style={[styles.card, styles.cardFirst, styles.cardLast, { backgroundColor: t.surface }]}>
      {Array.from({ length: 4 }, (_, i) => (
        <View key={i} style={styles.skeletonRow}>
          <View style={{ flex: 1, gap: space.sm }}>
            <Skeleton width={i % 2 ? '50%' : '65%'} height={13} />
            <Skeleton width="80%" />
          </View>
          <Skeleton width={56} height={20} round={radius.pill} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  header: { gap: space.lg, marginBottom: space.lg },
  chips: { flexDirection: 'row', gap: space.sm },
  form: { gap: space.md },
  stats: { flexDirection: 'row', borderRadius: radius.lg, paddingVertical: space.md },
  tile: { flex: 1, alignItems: 'center', gap: 1, paddingHorizontal: space.xs },
  card: { overflow: 'hidden' },
  cardFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  cardLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  failure: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  failureText: { flex: 1, gap: space.xs },
  failureTitle: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, minHeight: 60 },
});
