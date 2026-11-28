// Mail flow: what happened to recent mail, and what needs attention. Sends that failed (with
// Retry), the inbound log, blocked senders and suppressed recipients, under the week's numbers.
// The web app spreads these over its Mail flow and Settings pages; here they share one screen.
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { Badge, Row } from '@/components/Rows';
import { useToast } from '@/components/Toast';
import { Button, Chip, ErrorText, Field } from '@/components/ui';
import { blockPatternError, capitalize, clock, errorText, failureLine, INBOUND_FILTERS, INBOUND_TONE, timeAgo } from '@/lib/admin-system';
import { fileSize } from '@/lib/base64';
import { confirm, inform } from '@/lib/confirm';
import { fullDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';

type Tab = 'problems' | 'recent' | 'blocked' | 'suppressed';

type Item = { kind: 'failure'; f: Failure } | { kind: 'inbound'; e: InboundEntry } | { kind: 'blocked'; b: BlockedSender } | { kind: 'suppressed'; s: Suppression };

const keyOf = (x: Item) => (x.kind === 'failure' ? `f${x.f.id}` : x.kind === 'inbound' ? `i${x.e.id}` : x.kind === 'blocked' ? `b${x.b.id}` : `s${x.s.address}`);

export default function MailFlowScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Mail flow' }} />
      <AdminGate>
        <MailFlow />
      </AdminGate>
    </>
  );
}

function MailFlow() {
  const t = useTheme();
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
          right={<SmallButton label="Remove" busy={busy === `unblock:${b.id}`} onPress={() => void unblock(b)} />}
        />
      );
    } else {
      const s = item.s;
      body = (
        <Row
          first={first}
          label={s.address}
          detail={`${s.reason} · ${timeAgo(s.created_at)}${s.detail ? ` · ${s.detail}` : ''}`}
          right={<SmallButton label="Remove" busy={busy === `unsuppress:${s.address}`} onPress={() => void unsuppress(s)} />}
        />
      );
    }
    return <Card first={first} last={index === items.length - 1}>{body}</Card>;
  };

  const problems = failures.data?.length ?? 0;
  const tabs: [Tab, string][] = [
    ['problems', problems ? `Problems (${problems})` : 'Problems'],
    ['recent', 'Recent mail'],
    ['blocked', 'Blocked'],
    ['suppressed', 'Suppressed'],
  ];

  const header = (
    <View style={styles.header}>
      {overview.data?.stats ? <Stats week={overview.data.stats.week} today={overview.data.stats.today} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {tabs.map(([v, label]) => (
          <Chip
            key={v}
            label={label}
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
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="done"
            onSubmitEditing={() => void block()}
          />
          <ErrorText>{formError}</ErrorText>
          <Button title="Block" loading={busy === 'block'} disabled={!pattern.trim()} onPress={() => void block()} />
        </View>
      ) : tab === 'suppressed' ? (
        <Note>Addresses that bounced or marked your mail as spam. Sends to them are skipped, protecting your sender reputation.</Note>
      ) : null}
    </View>
  );

  const empty =
    tab === 'problems'
      ? { title: 'No problems', text: 'Bounces, complaints, failed sends and unreadable messages would appear here.' }
      : tab === 'recent'
        ? status
          ? { title: 'Nothing here', text: 'No recent mail with this outcome.' }
          : { title: 'No mail yet', text: 'Deliveries, rejections and spam show up here as mail arrives.' }
        : tab === 'blocked'
          ? { title: 'Nobody is blocked.', text: null }
          : { title: 'None', text: 'Delivery webhooks add addresses here automatically.' };

  return (
    <FlatList
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={styles.page}
      data={items}
      keyExtractor={keyOf}
      renderItem={renderItem}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      ListEmptyComponent={
        current.isLoading ? (
          <ActivityIndicator style={{ marginTop: 32 }} color={t.primary} />
        ) : current.error ? (
          <View style={styles.empty}>
            <ErrorText>{errorText(current.error, "This couldn't be loaded.")}</ErrorText>
            <Button title="Try again" kind="secondary" onPress={() => void current.refetch()} />
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: t.text }]}>{empty.title}</Text>
            {empty.text ? <Text style={[styles.emptyText, { color: t.muted }]}>{empty.text}</Text> : null}
          </View>
        )
      }
      ListFooterComponent={
        tab === 'recent' && items.length ? (
          inbound.isFetchingNextPage ? (
            <ActivityIndicator style={{ margin: 16 }} color={t.primary} />
          ) : inbound.hasNextPage ? (
            <Button title="Load more" kind="secondary" style={{ marginTop: 16 }} onPress={() => void inbound.fetchNextPage()} />
          ) : (
            <Text style={[styles.footer, { color: t.faint }]}>{items.length} recent events</Text>
          )
        ) : undefined
      }
      onEndReached={() => tab === 'recent' && inbound.hasNextPage && !inbound.isFetchingNextPage && void inbound.fetchNextPage()}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={t.primary} />}
    />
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
    <View style={{ gap: 6 }}>
      <Text style={[styles.sectionTitle, { color: t.muted }]}>Last 7 days</Text>
      <View style={[styles.stats, { backgroundColor: t.surface, borderColor: t.border }]}>
        {tiles.map(([label, key]) => (
          <View key={key} style={styles.tile} accessible accessibilityLabel={`${label}: ${week[key]} in 7 days, ${today[key]} today`}>
            <Text style={[styles.tileValue, { color: t.text }]}>{week[key].toLocaleString()}</Text>
            <Text style={[styles.tileLabel, { color: t.muted }]}>{label}</Text>
            <Text style={[styles.tileLabel, { color: t.faint }]}>{today[key].toLocaleString()} today</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function FailureRow({ f, first, busy, onRetry }: { f: Failure; first: boolean; busy: boolean; onRetry: () => void }) {
  const t = useTheme();
  return (
    <View style={[styles.failure, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}>
      <View style={styles.failureText}>
        <View style={styles.failureTitle}>
          <Badge label={f.kind === 'failed' ? 'Not sent' : 'Unreadable'} tone={f.kind === 'failed' ? 'bad' : 'warn'} />
          <Text style={[styles.subject, { color: t.text }]} numberOfLines={2}>
            {f.subject || '(no subject)'}
          </Text>
        </View>
        <Text style={[styles.small, { color: t.muted }]}>{failureLine(f)}</Text>
        {f.error ? <Text style={[styles.small, { color: t.danger }]}>{f.error}</Text> : null}
        {f.retryAt ? <Text style={[styles.small, { color: t.muted }]}>Retrying automatically {timeAgo(f.retryAt)}</Text> : null}
      </View>
      {f.kind === 'failed' ? <SmallButton label="Retry now" busy={busy} onPress={onRetry} /> : null}
    </View>
  );
}

function SmallButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  const t = useTheme();
  if (busy) return <ActivityIndicator color={t.primary} />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress} style={({ pressed }) => [styles.smallButton, { backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: t.primary, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

// A list row drawn as part of one rounded card, as Section does for a fixed list.
function Card({ first, last, children }: { first: boolean; last: boolean; children: ReactNode }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }, first && styles.cardFirst, last && styles.cardLast]}>{children}</View>;
}

function Note({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.note, { color: t.muted }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' },
  header: { gap: 14, marginBottom: 14 },
  chips: { flexDirection: 'row', gap: 8 },
  form: { gap: 10 },
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, paddingHorizontal: 4 },
  stats: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingVertical: 10 },
  tile: { flex: 1, alignItems: 'center', gap: 1 },
  tileValue: { fontSize: 20, fontWeight: '700' },
  tileLabel: { fontSize: 12 },
  card: { borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardFirst: { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  cardLast: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  failure: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  failureText: { flex: 1, gap: 4 },
  failureTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subject: { flex: 1, fontSize: 15, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18 },
  smallButton: { paddingHorizontal: 12, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 32, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  emptyText: { fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 420 },
  footer: { textAlign: 'center', fontSize: 12.5, padding: 16 },
});
