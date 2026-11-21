// One conversation: its messages, and what can be done with it.
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import type { Address, Message, ThreadAction, ThreadDetail } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { Attachments } from '@/components/Attachments';
import { Disconnected } from '@/components/Disconnected';
import { MailBody } from '@/components/MailBody';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { Centered, ErrorText } from '@/components/ui';
import { canReplyAll, fullAddress, longDate, ownAddresses, untilLabel } from '@/lib/conversation';
import { addressLabel, fullDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { hasRemoteImages } from '@/lib/html';
import { laterOptions, type Later } from '@/lib/later';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';

type ReplyMode = 'reply' | 'replyAll' | 'forward';

// An action on the conversation, and what follows once the server took it: back to the list, a
// toast, and the action that undoes it.
interface Run {
  action: ThreadAction;
  until?: number;
  leave?: boolean;
  done?: string;
  undo?: ThreadAction;
}

type SheetKind = { kind: 'more' } | { kind: 'snooze'; times: Later[] };

function compose(mode: ReplyMode, message: Message, threadId: number) {
  router.push({ pathname: '/compose', params: { mode, messageId: String(message.id), threadId: String(threadId) } });
}

// A conversation opened from a link has nothing to go back to.
function backToList() {
  if (router.canGoBack()) router.back();
  else router.replace('/inbox');
}

export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = Number(id);
  const { api, active, ready, disconnected } = useAccounts();
  const qc = useQueryClient();
  const toast = useToast();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const key = ['thread', active?.id, threadId];
  const q = useQuery({ queryKey: key, queryFn: () => api!.thread(threadId), enabled: !!api });
  // The mailbox's own addresses decide whether Reply all has anyone more to write to.
  const boxes = useQuery({ queryKey: ['mailboxes', active?.id], queryFn: () => api!.mailboxes(), enabled: !!api });
  const [sheetOpen, setSheetOpen] = useState(false);
  // Kept while the sheet slides away, so its options don't change under the reader's finger.
  const [sheet, setSheet] = useState<SheetKind>({ kind: 'more' });

  // Undo runs after the screen has gone, so it only uses the API and the cache.
  const undo = (action: ThreadAction) => {
    haptics.tap();
    api
      ?.act([threadId], action)
      .then(() => {
        qc.invalidateQueries({ queryKey: ['threads'] });
        qc.invalidateQueries({ queryKey: key });
      })
      .catch((e) => toast.show(e instanceof ApiError ? e.message : "That couldn't be undone."));
  };

  const run = useMutation({
    mutationFn: (r: Run) => api!.act([threadId], r.action, r.until),
    onSuccess: (_res, r) => {
      if (r.leave) haptics.success();
      if (r.done) toast.show(r.done, r.undo ? { label: 'Undo', onPress: () => undo(r.undo!) } : undefined);
      if (r.leave) backToList();
    },
    onError: () => haptics.warning(),
    onSettled: (_res, error, r) => {
      qc.invalidateQueries({ queryKey: ['threads'] });
      // Not fetched again on the way out: after Mark unread it would come back unread, and the
      // screen, still closing, would mark it read again.
      qc.invalidateQueries({ queryKey: key, refetchType: r.leave && !error ? 'none' : 'active' });
    },
  });

  const star = (starred: boolean) => {
    haptics.select();
    // Shown at once; the server's answer replaces it.
    qc.setQueryData<ThreadDetail>(key, (d) => (d ? { ...d, thread: { ...d.thread, starred } } : d));
    run.mutate({ action: starred ? 'star' : 'unstar' });
  };

  // Opening an unread conversation marks it read, as in the web app.
  const unread = q.data?.thread.unreadCount ?? 0;
  useEffect(() => {
    if (unread > 0 && api) {
      api
        .act([threadId], 'read')
        .then(() => qc.invalidateQueries({ queryKey: ['threads'] }))
        .catch(() => undefined);
    }
  }, [unread, api, threadId, qc]);

  if (ready && !api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;
  if (!ready || q.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (q.error || !q.data) {
    return (
      <Centered>
        <ErrorText>{q.error instanceof ApiError ? q.error.message : 'This conversation could not be loaded.'}</ErrorText>
      </Centered>
    );
  }

  const { thread, messages } = q.data;
  // Replies answer the last message that went out or came in, not a draft.
  const last = messages.filter((m) => m.status !== 'draft').at(-1);
  const own = ownAddresses(boxes.data?.find((b) => b.id === thread.mailboxId), active?.email);
  const folder = thread.folder;
  const openSheet = (next: SheetKind) => {
    setSheet(next);
    setSheetOpen(true);
  };

  const moreOptions: SheetOption[] = [
    { label: thread.starred ? 'Unstar' : 'Star', onPress: () => star(!thread.starred) },
    { label: 'Mark unread', onPress: () => run.mutate({ action: 'unread', leave: true }) },
    // The sheet closes before an option runs; opening it again here keeps it up with the times.
    { label: 'Snooze…', onPress: () => openSheet({ kind: 'snooze', times: laterOptions() }) },
    ...(thread.snoozedUntil
      ? [{ label: 'Unsnooze', detail: `Snoozed until ${untilLabel(thread.snoozedUntil)}`, onPress: () => run.mutate({ action: 'unsnooze', done: 'Unsnoozed' }) }]
      : []),
    folder === 'spam'
      ? { label: 'Not spam', onPress: () => run.mutate({ action: 'notspam', leave: true, done: 'Moved to Inbox' }) }
      : { label: 'Report spam', onPress: () => run.mutate({ action: 'spam', leave: true, done: 'Marked as spam', undo: 'inbox' }) },
    ...(folder === 'archive' || folder === 'spam' || folder === 'trash'
      ? [{ label: 'Move to Inbox', onPress: () => run.mutate({ action: 'inbox', leave: true, done: 'Moved to Inbox' }) }]
      : []),
  ];
  const snoozeOptions: SheetOption[] =
    sheet.kind === 'snooze'
      ? sheet.times.map((l) => ({
          label: l.label,
          detail: l.detail,
          onPress: () => run.mutate({ action: 'snooze', until: l.at, leave: true, done: `Snoozed until ${l.detail}`, undo: 'unsnooze' }),
        }))
      : [];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: '' }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 90 + insets.bottom }}>
        <Text style={[styles.subject, { color: t.text }]}>{thread.subject || '(no subject)'}</Text>
        {thread.snoozedUntil ? <Text style={[styles.snoozed, { color: t.muted }]}>Snoozed until {untilLabel(thread.snoozedUntil)}</Text> : null}
        {messages.map((m, i) => (
          <MessageCard key={m.id} message={m} expanded={i === messages.length - 1 || !m.isRead} threadId={threadId} own={own} />
        ))}
      </ScrollView>
      <View style={[styles.bar, { backgroundColor: t.surface, borderColor: t.border, paddingBottom: 10 + insets.bottom }]}>
        {run.error ? (
          <View style={styles.barError}>
            <ErrorText>{run.error instanceof ApiError ? run.error.message : String(run.error)}</ErrorText>
          </View>
        ) : null}
        <View style={styles.barRow}>
          {last && <BarButton label="Reply" onPress={() => compose('reply', last, threadId)} />}
          {last && canReplyAll(last, own) && <BarButton label="Reply all" onPress={() => compose('replyAll', last, threadId)} />}
          {last && <BarButton label="Forward" onPress={() => compose('forward', last, threadId)} />}
          {/* Already archived or deleted: Move to Inbox, under More, is what's left to do. */}
          {folder !== 'archive' && (
            <BarButton label="Archive" disabled={run.isPending} onPress={() => run.mutate({ action: 'archive', leave: true, done: 'Archived', undo: 'inbox' })} />
          )}
          {folder !== 'trash' && (
            <BarButton label="Delete" danger disabled={run.isPending} onPress={() => run.mutate({ action: 'trash', leave: true, done: 'Moved to Trash', undo: 'inbox' })} />
          )}
          <BarButton label="More" accessibilityLabel="More actions" onPress={() => openSheet({ kind: 'more' })} />
        </View>
      </View>
      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={sheet.kind === 'snooze' ? 'Snooze until' : undefined}
        options={sheet.kind === 'snooze' ? snoozeOptions : moreOptions}
      />
    </View>
  );
}

function MessageCard({ message: m, expanded: startOpen, threadId, own }: { message: Message; expanded: boolean; threadId: number; own: string[] }) {
  const t = useTheme();
  const { api, active } = useAccounts();
  const { settings } = useSettings();
  const [open, setOpen] = useState(startOpen);
  const [details, setDetails] = useState(false);
  const [imagesAllowed, setImagesAllowed] = useState(false);
  // Very large bodies come without their HTML; it is fetched when the message is opened.
  const deferred = m.html === null && !!m.htmlDeferred;
  const full = useQuery({ queryKey: ['message', active?.id, m.id], queryFn: () => api!.message(m.id), enabled: !!api && open && deferred });
  const html = deferred ? (full.data?.html ?? null) : m.html;
  const remote = useMemo(() => hasRemoteImages(html), [html]);
  const images = settings.images === 'always' || imagesAllowed;
  const attachments = m.attachments.filter((a) => !a.inline);
  const draft = m.status === 'draft';
  const recipients = [...m.to, ...m.cc].map(addressLabel).join(', ') || '(nobody)';
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`Message from ${addressLabel(m.from)}`} accessibilityState={{ expanded: open }}>
        <View style={styles.head}>
          <Text style={[styles.from, { color: t.text }]} numberOfLines={1}>
            {addressLabel(m.from)}
          </Text>
          <Text style={[styles.date, { color: t.muted }]}>{fullDate(m.sentAt)}</Text>
        </View>
        {!open && (
          <Text style={[styles.to, { color: t.muted }]} numberOfLines={1}>
            {draft ? 'Draft · ' : ''}
            {m.snippet}
          </Text>
        )}
      </Pressable>
      {open && (
        <>
          <Pressable
            onPress={() => setDetails((d) => !d)}
            accessibilityRole="button"
            accessibilityLabel={`To ${recipients}`}
            accessibilityHint={details ? 'Hides the details' : 'Shows who it was sent to and when'}
            accessibilityState={{ expanded: details }}
            hitSlop={{ top: 6, bottom: 6 }}
          >
            <Text style={[styles.to, { color: t.muted }]} numberOfLines={details ? undefined : 2}>
              {draft ? 'Draft · ' : ''}to {recipients} {details ? '▴' : '▾'}
            </Text>
          </Pressable>
          {details && <Details message={m} />}
          <View style={{ marginTop: 10 }}>
            {remote && !images && (
              <Pressable onPress={() => setImagesAllowed(true)} style={[styles.images, { backgroundColor: t.surface2 }]} accessibilityRole="button">
                <Text style={{ color: t.muted, fontSize: 13 }}>Images are hidden to protect your privacy. </Text>
                <Text style={{ color: t.primary, fontSize: 13, fontWeight: '600' }}>Show images</Text>
              </Pressable>
            )}
            {deferred && !full.data && !full.error ? (
              <ActivityIndicator style={{ marginVertical: 24 }} color={t.primary} />
            ) : (
              <MailBody html={html} text={full.data?.text ?? m.text} remoteImages={images} dark={t.dark} />
            )}
            {deferred && full.error ? (
              <Pressable onPress={() => void full.refetch()} accessibilityRole="button" style={{ marginTop: 8 }}>
                <ErrorText>The full message could not be loaded, so its text is shown. Tap to try again.</ErrorText>
              </Pressable>
            ) : null}
            <Attachments attachments={attachments} />
            {!draft && (
              <View style={styles.replyRow}>
                <ReplyButton label="Reply" onPress={() => compose('reply', m, threadId)} />
                {canReplyAll(m, own) && <ReplyButton label="Reply all" onPress={() => compose('replyAll', m, threadId)} />}
                <ReplyButton label="Forward" onPress={() => compose('forward', m, threadId)} />
              </View>
            )}
          </View>
        </>
      )}
    </View>
  );
}

// Everything about who a message went to, and when; tapping the "to" line shows it.
function Details({ message: m }: { message: Message }) {
  const t = useTheme();
  const list = (xs: Address[] | undefined) => (xs ?? []).map(fullAddress).join(', ');
  const replyTo = m.replyTo && m.replyTo.address.toLowerCase() !== m.from.address.toLowerCase() ? fullAddress(m.replyTo) : '';
  const rows: [string, string][] = [
    ['From', fullAddress(m.from)],
    ['Reply-To', replyTo],
    ['To', list(m.to)],
    ['Cc', list(m.cc)],
    // Sent mail only: the server never shows who else got a received message.
    ['Bcc', list(m.bcc)],
    ['Date', longDate(m.sentAt)],
  ];
  return (
    <View style={[styles.details, { backgroundColor: t.surface2 }]}>
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <View key={label} style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: t.muted }]}>{label}</Text>
            <Text selectable style={[styles.detailValue, { color: t.text }]}>
              {value}
            </Text>
          </View>
        ))}
    </View>
  );
}

function ReplyButton({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.replyButton, { borderColor: t.border, backgroundColor: pressed ? t.surface2 : t.surface }]}
    >
      <Text style={{ color: t.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function BarButton({ label, onPress, danger, disabled, accessibilityLabel }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean; accessibilityLabel?: string }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.barButton, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }]}
    >
      <Text numberOfLines={1} style={{ color: danger ? t.danger : t.primary, fontSize: 14, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  subject: { fontSize: 20, fontWeight: '700', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  snoozed: { fontSize: 13, paddingHorizontal: 16, marginTop: -4, marginBottom: 4 },
  card: { marginHorizontal: 12, marginTop: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  from: { flex: 1, fontSize: 15, fontWeight: '600' },
  date: { fontSize: 12 },
  to: { fontSize: 13, marginTop: 2 },
  details: { marginTop: 8, padding: 10, borderRadius: 8, gap: 6 },
  detailRow: { flexDirection: 'row', gap: 10 },
  detailLabel: { width: 64, fontSize: 13 },
  detailValue: { flex: 1, fontSize: 13, lineHeight: 18 },
  images: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, borderRadius: 8, marginBottom: 8 },
  replyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  replyButton: { height: 36, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  barError: { paddingHorizontal: 16, paddingBottom: 8 },
  barRow: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 4 },
  barButton: { flexShrink: 1, paddingHorizontal: 6, paddingVertical: 6 },
});
