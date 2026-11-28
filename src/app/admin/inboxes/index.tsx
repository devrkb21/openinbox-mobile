// Inboxes: every address that receives mail, personal or shared, with who reads it and its
// aliases, filtered by address or type. Mirrors the web app's Admin → Inboxes page (GET /mailboxes).
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listDomains, listMailboxes, peopleKeys, type AdminMailbox } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Badge } from '@/components/Rows';
import { Button, Centered, Chip, ErrorText } from '@/components/ui';
import { errorText, filterMailboxes, mailboxCounts, mailboxSummary, type KindFilter } from '@/lib/admin-people';
import { useTheme } from '@/lib/theme';

export default function InboxesScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Inboxes' }} />
      <AdminGate>
        <Inboxes />
      </AdminGate>
    </>
  );
}

function Inboxes() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { api, active } = useAccounts();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const mailboxes = useQuery({ queryKey: peopleKeys.mailboxes(active?.id), queryFn: () => listMailboxes(api!), enabled: !!api });
  const domains = useQuery({ queryKey: peopleKeys.domains(active?.id), queryFn: () => listDomains(api!), enabled: !!api });
  const list = useMemo(() => mailboxes.data ?? [], [mailboxes.data]);
  const counts = useMemo(() => mailboxCounts(list), [list]);
  const shown = useMemo(() => filterMailboxes(list, query, kind), [list, query, kind]);
  // New inboxes go on a connected domain; until there is one there's nothing to create.
  const noDomains = domains.isSuccess && !domains.data.length;

  const renderItem = useCallback(({ item }: { item: AdminMailbox }) => <InboxRow mailbox={item} />, []);

  if (mailboxes.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (mailboxes.error && !mailboxes.data) {
    return (
      <Centered>
        <ErrorText>{errorText(mailboxes.error)}</ErrorText>
        <Button title="Try again" kind="secondary" onPress={() => void mailboxes.refetch()} />
      </Centered>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen
        options={{
          headerRight: noDomains
            ? () => null
            : () => (
                <Pressable accessibilityRole="button" accessibilityLabel="New inbox" onPress={() => router.push('/admin/inboxes/new' as Href)} hitSlop={10}>
                  <Text style={[styles.headerButton, { color: t.primary }]}>New</Text>
                </Pressable>
              ),
        }}
      />
      {list.length > 0 && (
        <View style={[styles.top, { backgroundColor: t.surface, borderColor: t.border }]}>
          <TextInput
            accessibilityLabel="Filter inboxes"
            placeholder="Filter inboxes"
            placeholderTextColor={t.faint}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            style={[styles.search, { color: t.text, backgroundColor: t.surface2 }]}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label={`All ${counts.all}`} active={kind === 'all'} onPress={() => setKind('all')} />
            <Chip label={`Personal ${counts.personal}`} active={kind === 'personal'} onPress={() => setKind('personal')} />
            <Chip label={`Shared ${counts.shared}`} active={kind === 'shared'} onPress={() => setKind('shared')} />
          </ScrollView>
        </View>
      )}
      {mailboxes.error ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <ErrorText>{errorText(mailboxes.error)}</ErrorText>
        </View>
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(m) => String(m.id)}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={mailboxes.isRefetching} onRefresh={() => void mailboxes.refetch()} tintColor={t.primary} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: t.text }]}>{list.length ? 'No inboxes match.' : 'No inboxes yet'}</Text>
            {!list.length && (
              <Text style={[styles.emptyText, { color: t.muted }]}>
                {noDomains ? 'Add a domain first, then create inboxes on it.' : 'Create a shared inbox like support@, or add a user to give them one.'}
              </Text>
            )}
          </View>
        }
        ListFooterComponent={
          list.length ? (
            <Text style={[styles.footer, { color: t.faint }]}>Every address that receives mail. Aliases deliver into an existing inbox.</Text>
          ) : undefined
        }
        contentContainerStyle={{ paddingBottom: 24 + insets.bottom }}
      />
    </View>
  );
}

function InboxRow({ mailbox: m }: { mailbox: AdminMailbox }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${m.address}, ${mailboxSummary(m)}${m.unread ? `, ${m.unread} unread` : ''}`}
      onPress={() => router.push(`/admin/inboxes/${m.id}` as Href)}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.surface2 : t.bg }]}
    >
      <View style={styles.rowText}>
        <View style={styles.nameLine}>
          <Text numberOfLines={1} style={[styles.address, { color: t.text }]}>
            {m.address}
          </Text>
          {m.isCatchAll && <Badge label="Catch-all" />}
        </View>
        <Text numberOfLines={1} style={[styles.detail, { color: m.displayName ? t.muted : t.faint }]}>
          {m.displayName || 'No display name'}
        </Text>
        <Text numberOfLines={1} style={[styles.detail, { color: t.faint }]}>
          {mailboxSummary(m)}
        </Text>
      </View>
      {m.unread > 0 && <Badge label={m.unread.toLocaleString()} tone="primary" />}
      <Text style={[styles.chevron, { color: t.faint }]}>›</Text>
    </Pressable>
  );
}

function Separator() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginLeft: 16 }} />;
}

const styles = StyleSheet.create({
  top: { paddingTop: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  search: { height: 40, borderRadius: 10, paddingHorizontal: 12, fontSize: 15, marginHorizontal: 12 },
  chips: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  rowText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  address: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  detail: { fontSize: 13 },
  chevron: { fontSize: 22 },
  headerButton: { fontSize: 16, fontWeight: '600' },
  empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 24, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: '600' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  footer: { fontSize: 12.5, lineHeight: 17, padding: 16, textAlign: 'center' },
});
