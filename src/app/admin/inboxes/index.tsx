// Inboxes: every address that receives mail, personal or shared, with who reads it and its
// aliases, filtered by address or type. Mirrors the web app's Admin → Inboxes page (GET /mailboxes).
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, CircleAlert, Inbox, Plus, Search, SearchX, Users } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listDomains, listMailboxes, peopleKeys, type AdminMailbox } from '@/api/admin-people';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { errorText, filterMailboxes, mailboxCounts, mailboxSummary, plural, type KindFilter } from '@/lib/admin-people';
import { useTheme } from '@/lib/theme';
import { AppBar, Badge, Button, Chip, EmptyState, ErrorState, font, Icon, IconButton, ListSkeleton, radius, space, Tap, Txt, type } from '@/ui';

const TILE = 40;

export default function InboxesScreen() {
  return (
    <AdminGate>
      <Inboxes />
    </AdminGate>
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

  const last = shown.length - 1;
  const renderItem = useCallback(({ item, index }: { item: AdminMailbox; index: number }) => <InboxRow mailbox={item} first={index === 0} last={index === last} />, [last]);

  const add = () => router.push('/admin/inboxes/new' as Href);

  if (mailboxes.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Inboxes" border />
        <View style={styles.page}>
          <View style={[styles.cardFirst, styles.cardLast, { backgroundColor: t.surface, overflow: 'hidden' }]}>
            <ListSkeleton rows={6} />
          </View>
        </View>
      </View>
    );
  }
  if (mailboxes.error && !mailboxes.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Inboxes" border />
        <View style={styles.center}>
          <ErrorState message={errorText(mailboxes.error)} onRetry={() => void mailboxes.refetch()} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* The filter band under the bar carries the hairline when it's there. */}
      <AppBar
        title="Inboxes"
        subtitle={list.length ? plural(list.length, 'inbox', 'inboxes') : undefined}
        border={!list.length}
        right={noDomains ? undefined : <IconButton icon={Plus} label="New inbox" onPress={add} />}
      />
      {list.length > 0 && (
        <View style={{ backgroundColor: t.surface, borderBottomWidth: 1, borderBottomColor: t.border }}>
          <View style={[styles.search, { backgroundColor: t.surface2 }]}>
            <Icon icon={Search} size={18} color={t.faint} />
            <TextInput
              accessibilityLabel="Filter inboxes"
              placeholder="Filter inboxes"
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
            <Chip label="All" count={counts.all} active={kind === 'all'} onPress={() => setKind('all')} />
            <Chip label="Personal" count={counts.personal} active={kind === 'personal'} onPress={() => setKind('personal')} />
            <Chip label="Shared" count={counts.shared} active={kind === 'shared'} onPress={() => setKind('shared')} />
          </ScrollView>
        </View>
      )}
      {mailboxes.error ? (
        <View style={[styles.notice, { backgroundColor: t.dangerSoft }]}>
          <Icon icon={CircleAlert} size={18} color={t.danger} />
          <Txt accessibilityRole="alert" variant="callout" color={t.danger} style={{ flex: 1 }}>
            {errorText(mailboxes.error)}
          </Txt>
        </View>
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(m) => String(m.id)}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={mailboxes.isRefetching} onRefresh={() => void mailboxes.refetch()} tintColor={t.primary} />}
        ListEmptyComponent={
          list.length ? (
            <EmptyState icon={SearchX} title="No inboxes match." />
          ) : (
            <EmptyState
              icon={Inbox}
              title="No inboxes yet"
              text={noDomains ? 'Add a domain first, then create inboxes on it.' : 'Create a shared inbox like support@, or add a user to give them one.'}
              action={noDomains ? undefined : <Button title="New inbox" icon={Plus} onPress={add} />}
            />
          )
        }
        ListFooterComponent={
          list.length ? (
            <Txt variant="caption" color={t.faint} align="center" style={styles.footer}>
              Every address that receives mail. Aliases deliver into an existing inbox.
            </Txt>
          ) : undefined
        }
        contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
      />
    </View>
  );
}

// A row of the list, drawn as part of one rounded card.
function InboxRow({ mailbox: m, first, last }: { mailbox: AdminMailbox; first: boolean; last: boolean }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.surface, overflow: 'hidden' }, first && styles.cardFirst, last && styles.cardLast]}>
      {first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: space.lg + TILE + space.md }} />}
      <Tap
      accessibilityRole="button"
      accessibilityLabel={`${m.address}, ${mailboxSummary(m)}${m.unread ? `, ${m.unread} unread` : ''}`}
      onPress={() => router.push(`/admin/inboxes/${m.id}` as Href)}
      scale={1}
      highlight={t.surface2}
    >
      <View style={styles.row}>
        <View style={[styles.tile, { backgroundColor: t.primarySoft }]}>
          <Icon icon={m.kind === 'shared' ? Users : Inbox} size={20} color={t.primarySoftText} />
        </View>
        <View style={styles.rowText}>
          <View style={styles.nameLine}>
            <Txt variant="body" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
              {m.address}
            </Txt>
            {m.isCatchAll && <Badge label="Catch-all" />}
          </View>
          <Txt variant="callout" color={m.displayName ? t.muted : t.faint} numberOfLines={1}>
            {m.displayName || 'No display name'}
          </Txt>
          <Txt variant="caption" color={t.faint} numberOfLines={1}>
            {mailboxSummary(m)}
          </Txt>
        </View>
        {m.unread > 0 && <Badge label={m.unread.toLocaleString()} tone="primary" />}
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
  tile: { width: TILE, height: TILE, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.lg },
});
