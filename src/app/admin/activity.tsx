// Activity: the audit log, newest first and grouped by day. Who did what, to what, when and from
// where; tap an entry for its details. Mirrors the web app's Activity page.
import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { History, RefreshCw } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { auditLog, nextBefore, type AuditEntry } from '@/api/admin-system';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Section } from '@/components/Rows';
import { actionTone, activityLine, clock, detailLines, errorText, groupByDay, timeAgo, type Tone } from '@/lib/admin-system';
import { inform } from '@/lib/confirm';
import { fullDate } from '@/lib/format';
import { useTheme, type Theme } from '@/lib/theme';
import { AppBar, Button, EmptyState, ErrorState, IconButton, radius, Skeleton, space, Tap, Txt } from '@/ui';

const DOT = 8;

export default function ActivityScreen() {
  return (
    <AdminGate>
      <Activity />
    </AdminGate>
  );
}

function Activity() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { api, active } = useAccounts();
  const [refreshing, setRefreshing] = useState(false);
  const log = useInfiniteQuery({
    queryKey: ['admin', active?.id, 'audit'],
    queryFn: ({ pageParam }) => auditLog(api!, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => nextBefore(last),
    enabled: !!api,
  });

  const refresh = async () => {
    setRefreshing(true);
    await log.refetch().catch(() => undefined);
    setRefreshing(false);
  };
  const bar = <AppBar title="Activity" right={<IconButton icon={RefreshCw} label="Refresh" onPress={() => void refresh()} />} />;

  if (log.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <View accessibilityLabel="Loading" style={styles.page}>
          <View style={{ paddingHorizontal: space.md, marginBottom: space.sm }}>
            <Skeleton width={72} height={11} />
          </View>
          <View style={[styles.block, { backgroundColor: t.surface }]}>
            {Array.from({ length: 7 }, (_, i) => (
              <View key={i} style={styles.row}>
                <Skeleton width={DOT} height={DOT} round={DOT / 2} />
                <View style={{ flex: 1, gap: space.sm }}>
                  <Skeleton width={i % 2 ? '60%' : '75%'} height={13} />
                  <Skeleton width="40%" />
                </View>
              </View>
            ))}
          </View>
        </View>
      </View>
    );
  }
  if (log.error && !log.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <View style={styles.center}>
          <ErrorState message={errorText(log.error, "The activity couldn't be loaded.")} onRetry={() => void log.refetch()} />
        </View>
      </View>
    );
  }

  const days = groupByDay(log.data?.pages.flat() ?? []);
  const more = () => {
    if (log.hasNextPage && !log.isFetchingNextPage) void log.fetchNextPage();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {bar}
      <FlatList
        contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
        data={days}
        keyExtractor={(d) => d.day}
        renderItem={({ item }) => (
          <View style={styles.day}>
            <Section title={item.day}>
              {item.items.map((e, i) => (
                <Entry key={e.id} entry={e} first={i === 0} />
              ))}
            </Section>
          </View>
        )}
        ListHeaderComponent={
          days.length ? (
            <Txt variant="caption" color={t.muted} style={styles.intro}>
              Sign-ins and changes to users, inboxes, domains, credentials and settings.
            </Txt>
          ) : undefined
        }
        ListEmptyComponent={<EmptyState icon={History} title="No activity yet" text="Sign-ins and changes to users, inboxes, domains and settings are listed here." />}
        ListFooterComponent={
          log.isFetchingNextPage ? (
            <ActivityIndicator style={{ margin: space.xl }} color={t.primary} />
          ) : log.hasNextPage ? (
            <Button title="Load more" kind="secondary" onPress={more} />
          ) : log.error ? (
            <Txt accessibilityRole="alert" variant="callout" color={t.danger} align="center">
              {errorText(log.error)}
            </Txt>
          ) : undefined
        }
        onEndReached={more}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={t.primary} />}
      />
    </View>
  );
}

const dotColor = (tone: Tone, t: Theme) => ({ good: t.success, bad: t.danger, primary: t.primary, warn: t.warning, neutral: t.faint })[tone];

function Entry({ entry: e, first }: { entry: AuditEntry; first: boolean }) {
  const t = useTheme();
  const { who, what, target } = activityLine(e);
  const sentence = `${who} ${what}${target ? ` ${target}` : ''}`;
  const where = e.ip ? ` · from ${e.ip}` : '';
  const show = () => inform(sentence, [`When: ${fullDate(e.at)}`, e.ip ? `From: ${e.ip}` : null, ...detailLines(e.details)].filter(Boolean).join('\n'));
  return (
    <View>
      {first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: space.lg + DOT + space.md }} />}
      <Tap accessibilityRole="button" accessibilityLabel={`${sentence}, ${timeAgo(e.at)}`} onPress={show} scale={1} highlight={t.surface2}>
        <View style={styles.row}>
          <View style={[styles.dot, { backgroundColor: dotColor(actionTone(e.action), t) }]} />
          <View style={styles.text}>
            <Txt variant="body" color={t.muted} numberOfLines={3}>
              <Txt weight="semibold">{who}</Txt> {what}
              {target ? <Txt weight="medium"> {target}</Txt> : null}
            </Txt>
            <Txt variant="caption" color={t.faint} numberOfLines={1}>
              {clock(e.at)} · {timeAgo(e.at)}
              {where}
            </Txt>
          </View>
        </View>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  day: { marginBottom: space.xl },
  intro: { paddingHorizontal: space.md, marginBottom: space.lg },
  block: { borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 54 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  text: { flex: 1, gap: 2 },
});
