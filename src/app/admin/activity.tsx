// Activity: the audit log, newest first and grouped by day. Who did what, to what, when and from
// where; tap an entry for its details. Mirrors the web app's Activity page.
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { auditLog, nextBefore, type AuditEntry } from '@/api/admin-system';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Section } from '@/components/Rows';
import { Button, Centered, ErrorText } from '@/components/ui';
import { actionTone, activityLine, clock, detailLines, errorText, groupByDay, timeAgo, type Tone } from '@/lib/admin-system';
import { inform } from '@/lib/confirm';
import { fullDate } from '@/lib/format';
import { useTheme, type Theme } from '@/lib/theme';

export default function ActivityScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Activity' }} />
      <AdminGate>
        <Activity />
      </AdminGate>
    </>
  );
}

function Activity() {
  const t = useTheme();
  const { api, active } = useAccounts();
  const [refreshing, setRefreshing] = useState(false);
  const log = useInfiniteQuery({
    queryKey: ['admin', active?.id, 'audit'],
    queryFn: ({ pageParam }) => auditLog(api!, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => nextBefore(last),
    enabled: !!api,
  });

  if (log.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (log.error && !log.data) {
    return (
      <Centered>
        <ErrorText>{errorText(log.error, "The activity couldn't be loaded.")}</ErrorText>
        <Button title="Try again" kind="secondary" onPress={() => void log.refetch()} />
      </Centered>
    );
  }

  const days = groupByDay(log.data?.pages.flat() ?? []);
  const more = () => {
    if (log.hasNextPage && !log.isFetchingNextPage) void log.fetchNextPage();
  };

  return (
    <FlatList
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={styles.page}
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
      ListHeaderComponent={<Text style={[styles.intro, { color: t.muted }]}>Sign-ins and changes to users, inboxes, domains, credentials and settings.</Text>}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: t.text }]}>No activity yet</Text>
          <Text style={[styles.emptyText, { color: t.muted }]}>Sign-ins and changes to users, inboxes, domains and settings are listed here.</Text>
        </View>
      }
      ListFooterComponent={
        log.isFetchingNextPage ? (
          <ActivityIndicator style={{ margin: 20 }} color={t.primary} />
        ) : log.hasNextPage ? (
          <Button title="Load more" kind="secondary" style={{ marginTop: 20 }} onPress={more} />
        ) : log.error ? (
          <View style={{ marginTop: 20 }}>
            <ErrorText>{errorText(log.error)}</ErrorText>
          </View>
        ) : undefined
      }
      onEndReached={more}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await log.refetch().catch(() => undefined);
            setRefreshing(false);
          }}
          tintColor={t.primary}
        />
      }
    />
  );
}

const dotColor = (tone: Tone, t: Theme) => ({ good: t.success, bad: t.danger, primary: t.primary, warn: '#f59e0b', neutral: t.faint })[tone];

function Entry({ entry: e, first }: { entry: AuditEntry; first: boolean }) {
  const t = useTheme();
  const { who, what, target } = activityLine(e);
  const sentence = `${who} ${what}${target ? ` ${target}` : ''}`;
  const where = e.ip ? ` · from ${e.ip}` : '';
  const show = () => inform(sentence, [`When: ${fullDate(e.at)}`, e.ip ? `From: ${e.ip}` : null, ...detailLines(e.details)].filter(Boolean).join('\n'));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sentence}, ${timeAgo(e.at)}`}
      onPress={show}
      style={({ pressed }) => [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}
    >
      <View style={[styles.dot, { backgroundColor: dotColor(actionTone(e.action), t) }]} />
      <View style={styles.text}>
        <Text style={[styles.sentence, { color: t.muted }]} numberOfLines={3}>
          <Text style={{ color: t.text, fontWeight: '600' }}>{who}</Text> {what}
          {target ? <Text style={{ color: t.text, fontWeight: '500' }}> {target}</Text> : null}
        </Text>
        <Text style={[styles.when, { color: t.faint }]} numberOfLines={1}>
          {clock(e.at)} · {timeAgo(e.at)}
          {where}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' },
  day: { marginBottom: 20 },
  intro: { fontSize: 13, lineHeight: 18, paddingHorizontal: 4, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, minHeight: 52 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, gap: 2 },
  sentence: { fontSize: 15, lineHeight: 20 },
  when: { fontSize: 12.5 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 420 },
});
