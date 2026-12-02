// One conversation: its messages, and what can be done with it.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { cubicBezier, Easing, Extrapolation, FadeIn, FadeOut, interpolate, LayoutAnimationConfig, LinearTransition, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlarmClockOff,
  Archive,
  ChevronDown,
  CircleAlert,
  Clock,
  Forward,
  ImageOff,
  Inbox,
  Mail,
  MoreVertical,
  Paperclip,
  Reply,
  ReplyAll,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Star,
  StarOff,
  Trash2,
} from 'lucide-react-native';
import { ApiError } from '@/api/client';
import type { Address, Message, ThreadAction, ThreadDetail, ThreadSummary } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { Attachments } from '@/components/Attachments';
import { Disconnected } from '@/components/Disconnected';
import { MailBody } from '@/components/MailBody';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { canReplyAll, fullAddress, longDate, messageTime, ownAddresses, recipientsLabel, replyTarget, untilLabel } from '@/lib/conversation';
import { addressLabel, shortDate } from '@/lib/format';
import { confirm } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { hasRemoteImages } from '@/lib/html';
import { laterOptions, type Later } from '@/lib/later';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';
import { AppBar, Avatar, Badge, ErrorState, goBack, HIT, Icon, IconButton, motion, radius, Skeleton, space, Tap, Txt, type LucideIcon, type Tone, type as typeScale } from '@/ui';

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

type SheetKind = { kind: 'more' } | { kind: 'snooze'; times: Later[] } | { kind: 'message'; message: Message };

// The folders worth a badge under the subject; the inbox is where mail is expected to be.
const FOLDERS: Record<string, { label: string; tone: Tone }> = {
  archive: { label: 'Archive', tone: 'neutral' },
  spam: { label: 'Spam', tone: 'warn' },
  trash: { label: 'Trash', tone: 'bad' },
};

const AVATAR = 40;
// On a tablet or in a browser the conversation stays a readable column.
const COLUMN = { width: '100%', maxWidth: 760, alignSelf: 'center' } as const;

// Starts fast and settles: the screen answers the tap at once.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
// What sits below a message that opens or closes slides to its new place instead of jumping.
// Not in a browser, where a moving frame would stretch the mail inside it.
const MOVE = Platform.OS === 'web' ? undefined : LinearTransition.duration(motion.base).easing(EASE_OUT);
const APPEAR = FadeIn.duration(180);
const LEAVE = FadeOut.duration(120);
// Android's web view can break while something around it fades, so there the body is only
// uncovered as its message grows.
const BODY_APPEAR = Platform.OS === 'android' ? undefined : APPEAR;
const BODY_LEAVE = Platform.OS === 'android' ? undefined : LEAVE;

function compose(mode: ReplyMode, message: Message, threadId: number) {
  router.push({ pathname: '/compose', params: { mode, messageId: String(message.id), threadId: String(threadId) } });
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

  // The line under the top bar fades in as the content scrolls beneath it. Followed on the UI
  // thread, so scrolling never waits for a render.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  const barLine = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [0, 12], [0, 1], Extrapolation.CLAMP) }));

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
      if (r.leave) goBack();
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
      <Frame>
        <ThreadSkeleton />
      </Frame>
    );
  }
  if (q.error || !q.data) {
    return (
      <Frame>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <ErrorState message={q.error instanceof ApiError ? q.error.message : 'This conversation could not be loaded.'} onRetry={() => void q.refetch()} />
        </View>
      </Frame>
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
  // On its way out: a second tap would act twice. Starring doesn't dim the bar.
  const leaving = run.isPending && !!run.variables?.leave;
  const markUnread = () => run.mutate({ action: 'unread', leave: true });
  const deleteForever = async () => {
    if (await confirm('Delete forever?', "This deletes the conversation for good. It can't be undone.", 'Delete forever', true)) run.mutate({ action: 'delete', leave: true, done: 'Deleted forever' });
  };
  const moveToInbox = () => run.mutate({ action: 'inbox', leave: true, done: 'Moved to Inbox' });

  const moreOptions: SheetOption[] = [
    { label: thread.starred ? 'Unstar' : 'Star', icon: thread.starred ? StarOff : Star, onPress: () => star(!thread.starred) },
    { label: 'Mark unread', icon: Mail, onPress: markUnread },
    // The sheet closes before an option runs; opening it again here keeps it up with the times.
    { label: 'Snooze…', icon: Clock, onPress: () => openSheet({ kind: 'snooze', times: laterOptions() }) },
    ...(thread.snoozedUntil
      ? [{ label: 'Unsnooze', icon: AlarmClockOff, detail: `Snoozed until ${untilLabel(thread.snoozedUntil)}`, onPress: () => run.mutate({ action: 'unsnooze', done: 'Unsnoozed' }) }]
      : []),
    folder === 'spam'
      ? { label: 'Not spam', icon: ShieldCheck, onPress: () => run.mutate({ action: 'notspam', leave: true, done: 'Moved to Inbox' }) }
      : { label: 'Report spam', icon: ShieldAlert, onPress: () => run.mutate({ action: 'spam', leave: true, done: 'Marked as spam', undo: 'inbox' }) },
    ...(folder === 'archive' || folder === 'spam' || folder === 'trash' ? [{ label: 'Move to Inbox', icon: Inbox, onPress: moveToInbox }] : []),
    // Only what is already in Trash or Spam can be deleted for good.
    ...(folder === 'spam' || folder === 'trash' ? [{ label: 'Delete forever', icon: Trash2, danger: true, onPress: () => void deleteForever() }] : []),
  ];
  const sheetOptions = (): SheetOption[] => {
    if (sheet.kind === 'snooze') {
      return sheet.times.map((l) => ({
        label: l.label,
        detail: l.detail,
        icon: Clock,
        onPress: () => run.mutate({ action: 'snooze', until: l.at, leave: true, done: `Snoozed until ${l.detail}`, undo: 'unsnooze' }),
      }));
    }
    if (sheet.kind === 'message') {
      const m = sheet.message;
      return [
        { label: 'Reply', icon: Reply, onPress: () => compose('reply', m, threadId) },
        ...(canReplyAll(m, own) ? [{ label: 'Reply all', icon: ReplyAll, onPress: () => compose('replyAll', m, threadId) }] : []),
        { label: 'Forward', icon: Forward, onPress: () => compose('forward', m, threadId) },
      ];
    }
    return moreOptions;
  };
  const sheetTitle = sheet.kind === 'snooze' ? 'Snooze until' : sheet.kind === 'message' ? addressLabel(sheet.message.from) : undefined;

  const replyTo = last ? addressLabel(replyTarget(last)) : '';
  const replyLabel = replyTo ? `Reply to ${replyTo}` : 'Reply';
  const failure = run.error ? (run.error instanceof ApiError ? run.error.message : String(run.error)) : '';

  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <Stack.Screen options={{ title: '' }} />
      <AppBar
        right={
          <>
            {/* Already archived: the way back to the inbox takes Archive's place. */}
            {folder === 'archive' ? (
              <IconButton icon={Inbox} label="Move to inbox" disabled={leaving} onPress={moveToInbox} />
            ) : (
              <IconButton icon={Archive} label="Archive" disabled={leaving} onPress={() => run.mutate({ action: 'archive', leave: true, done: 'Archived', undo: 'inbox' })} />
            )}
            {folder !== 'trash' && (
              <IconButton icon={Trash2} label="Delete" disabled={leaving} onPress={() => run.mutate({ action: 'trash', leave: true, done: 'Moved to Trash', undo: 'inbox' })} />
            )}
            <IconButton icon={Mail} label="Mark unread" disabled={leaving} onPress={markUnread} />
            <IconButton icon={MoreVertical} label="More actions" onPress={() => openSheet({ kind: 'more' })} />
          </>
        }
      />
      <View style={{ flex: 1 }}>
        <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: space.xxl + (last ? 0 : insets.bottom) }}>
          <View style={COLUMN}>
            <Subject thread={thread} onStar={() => star(!thread.starred)} />
            {/* Messages that start open are simply there; only ones opened by hand fade in. */}
            <LayoutAnimationConfig skipEntering>
              {messages.map((m, i) => (
                <MessageItem key={m.id} message={m} expanded={i === messages.length - 1 || !m.isRead} own={own} onMore={(message) => openSheet({ kind: 'message', message })} />
              ))}
            </LayoutAnimationConfig>
          </View>
        </Animated.ScrollView>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: t.border, pointerEvents: 'none' }, barLine]} />
      </View>
      {last || failure ? (
        <View style={{ backgroundColor: t.surface, borderTopWidth: 1, borderTopColor: t.border, paddingTop: space.sm + 2, paddingBottom: space.sm + 2 + insets.bottom, paddingHorizontal: space.lg }}>
          <View style={[COLUMN, { gap: space.sm + 2 }]}>
            {failure ? <Notice icon={CircleAlert} text={failure} /> : null}
            {last ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Tap
                  accessibilityRole="button"
                  accessibilityLabel={replyLabel}
                  onPress={() => compose('reply', last, threadId)}
                  scale={0.98}
                  style={{ flex: 1, height: HIT, borderRadius: radius.pill, backgroundColor: t.surface2, flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingHorizontal: space.lg }}
                >
                  <Icon icon={Reply} size={18} color={t.muted} />
                  <Txt variant="body" weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {replyLabel}
                  </Txt>
                </Tap>
                {canReplyAll(last, own) && <IconButton icon={ReplyAll} label="Reply all" tone="soft" size={20} onPress={() => compose('replyAll', last, threadId)} />}
                <IconButton icon={Forward} label="Forward" tone="soft" size={20} onPress={() => compose('forward', last, threadId)} />
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={sheetTitle} options={sheetOptions()} />
    </View>
  );
}

// The screen while there is no conversation to show: the bar, to go back with, over a
// placeholder or an error.
function Frame({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <Stack.Screen options={{ title: '' }} />
      <AppBar />
      {children}
    </View>
  );
}

// The subject, what's unusual about where the conversation is, and its star.
function Subject({ thread, onStar }: { thread: ThreadSummary; onStar: () => void }) {
  const t = useTheme();
  const folder = FOLDERS[thread.folder];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingLeft: space.lg, paddingRight: space.xs, paddingTop: space.xs, paddingBottom: space.md }}>
      {/* Padded so the first line of the subject lines up with the star. */}
      <View style={{ flex: 1, gap: space.sm, paddingTop: (HIT - typeScale.title.lineHeight) / 2 }}>
        <Txt variant="title" accessibilityRole="header">
          {thread.subject || '(no subject)'}
        </Txt>
        {folder || thread.snoozedUntil ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
            {folder ? <Badge label={folder.label} tone={folder.tone} /> : null}
            {thread.snoozedUntil ? <Badge label={`Snoozed until ${untilLabel(thread.snoozedUntil)}`} tone="primary" /> : null}
          </View>
        ) : null}
      </View>
      <IconButton icon={Star} label={thread.starred ? 'Unstar' : 'Star'} color={thread.starred ? t.star : t.muted} fill={thread.starred ? t.star : undefined} onPress={onStar} />
    </View>
  );
}

function MessageItem({ message: m, expanded: startOpen, own, onMore }: { message: Message; expanded: boolean; own: string[]; onMore: (message: Message) => void }) {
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
  const sender = addressLabel(m.from);
  const recipients = recipientsLabel(m, own);
  const actions = open && !draft;

  return (
    <Animated.View layout={MOVE} style={{ borderTopWidth: 1, borderTopColor: t.border, overflow: 'hidden' }}>
      <View>
        {/* The whole head opens and closes the message. It lies under the text, so the controls
            drawn over it (the details line, More) stay their own buttons for a screen reader. */}
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`${draft ? 'Draft' : 'Message'} from ${sender}, ${shortDate(m.sentAt)}`}
          accessibilityHint={open ? 'Closes the message' : 'Opens the message'}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((o) => !o)}
          scale={1}
          highlight={t.surface2}
          style={StyleSheet.absoluteFill}
        />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingLeft: space.lg, paddingRight: actions ? space.xs : space.lg, paddingVertical: space.md, pointerEvents: 'box-none' }}>
          <View aria-hidden style={{ pointerEvents: 'none' }}>
            <Avatar person={m.from} size={AVATAR} />
          </View>
          <View style={{ flex: 1, minWidth: 0, pointerEvents: 'box-none' }}>
            <View aria-hidden style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: typeScale.headline.lineHeight, pointerEvents: 'none' }}>
              <Txt variant={open ? 'headline' : 'body'} weight={open ? undefined : m.isRead ? 'medium' : 'semibold'} numberOfLines={1} style={{ flexShrink: 1 }}>
                {sender}
              </Txt>
              {draft ? <Badge label="Draft" tone="warn" /> : null}
              <View style={{ flex: 1 }} />
              {!open && attachments.length > 0 ? <Icon icon={Paperclip} size={14} color={t.faint} /> : null}
              <Txt variant="caption" color={t.muted}>
                {open ? messageTime(m.sentAt) : shortDate(m.sentAt)}
              </Txt>
            </View>
            {open ? (
              <Tap
                accessibilityRole="button"
                accessibilityLabel={`To ${recipients}`}
                accessibilityHint={details ? 'Hides the details' : 'Shows who it was sent to and when'}
                accessibilityState={{ expanded: details }}
                onPress={() => setDetails((d) => !d)}
                hitSlop={{ top: 10, bottom: 14, right: 12 }}
                scale={0.98}
                style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 2 }}
              >
                <Txt variant="caption" color={t.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
                  to {recipients}
                </Txt>
                <Animated.View style={{ transform: [{ rotate: details ? '180deg' : '0deg' }], transitionProperty: 'transform', transitionDuration: motion.fast, transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1) }}>
                  <Icon icon={ChevronDown} size={14} color={t.muted} />
                </Animated.View>
              </Tap>
            ) : (
              <View aria-hidden style={{ pointerEvents: 'none' }}>
                <Txt variant="callout" color={t.muted} numberOfLines={1}>
                  {m.snippet || ' '}
                </Txt>
              </View>
            )}
          </View>
          {/* Raised so the icon sits on the sender's line, not below it. */}
          {actions ? (
            <View style={{ marginTop: -(HIT - typeScale.headline.lineHeight) / 2 }}>
              <IconButton icon={MoreVertical} label={`Reply to or forward the message from ${sender}`} color={t.muted} size={20} onPress={() => onMore(m)} />
            </View>
          ) : null}
        </View>
      </View>
      {open && (
        <Animated.View entering={BODY_APPEAR} exiting={BODY_LEAVE} style={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }}>
          {details && (
            <Animated.View entering={APPEAR} exiting={LEAVE}>
              <Details message={m} />
            </Animated.View>
          )}
          {remote && !images && (
            <Animated.View layout={MOVE} exiting={LEAVE}>
              <Tap
                accessibilityRole="button"
                accessibilityLabel="Images are hidden. Show images"
                onPress={() => setImagesAllowed(true)}
                scale={0.98}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: t.surface2 }}
              >
                <Icon icon={ImageOff} size={16} color={t.muted} />
                <Txt variant="callout" color={t.muted} numberOfLines={1} style={{ flex: 1 }}>
                  Images are hidden
                </Txt>
                <Txt variant="callout" weight="semibold" color={t.primary}>
                  Show
                </Txt>
              </Tap>
            </Animated.View>
          )}
          <Animated.View layout={MOVE}>
            {deferred && !full.data && !full.error ? <BodySkeleton /> : <MailBody html={html} text={full.data?.text ?? m.text} remoteImages={images} />}
          </Animated.View>
          {deferred && full.error ? (
            <Animated.View layout={MOVE}>
              <Tap accessibilityRole="button" accessibilityLabel="The full message could not be loaded, so its text is shown. Try again" onPress={() => void full.refetch()} scale={0.98}>
                <Notice icon={RotateCw} text="The full message could not be loaded, so its text is shown. Tap to try again." />
              </Tap>
            </Animated.View>
          ) : null}
          {attachments.length > 0 && (
            <Animated.View layout={MOVE}>
              <Attachments attachments={attachments} />
            </Animated.View>
          )}
        </Animated.View>
      )}
    </Animated.View>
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
    <View style={{ backgroundColor: t.surface2, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2, gap: space.sm }}>
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <View key={label} style={{ flexDirection: 'row', gap: space.md }}>
            <Txt variant="caption" color={t.muted} style={{ width: 60, lineHeight: typeScale.callout.lineHeight }}>
              {label}
            </Txt>
            <Txt variant="callout" selectable style={{ flex: 1 }}>
              {value}
            </Txt>
          </View>
        ))}
    </View>
  );
}

// A slim tinted line that says something went wrong, in a message or with an action.
function Notice({ icon, text }: { icon: LucideIcon; text: string }) {
  const t = useTheme();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm + 2, borderRadius: radius.md, backgroundColor: t.dangerSoft }}>
      <Icon icon={icon} size={16} color={t.danger} />
      <Txt variant="callout" color={t.danger} style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

// Lines of text, while a large body is on its way.
function BodySkeleton() {
  return (
    <View accessibilityLabel="Loading the message" style={{ gap: 10, paddingVertical: space.xs }}>
      <Skeleton width="92%" />
      <Skeleton width="100%" />
      <Skeleton width="84%" />
      <Skeleton width="56%" />
    </View>
  );
}

// The shape of a conversation while it loads: a subject, earlier messages closed, the last open.
function ThreadSkeleton() {
  const t = useTheme();
  const head = (name: `${number}%`, line: `${number}%`) => (
    <View style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: t.border }}>
      <Skeleton width={AVATAR} height={AVATAR} round={AVATAR / 2} />
      <View style={{ flex: 1, gap: 9, paddingTop: 5 }}>
        <Skeleton width={name} height={13} />
        <Skeleton width={line} />
      </View>
    </View>
  );
  return (
    <View accessibilityLabel="Loading the conversation" style={COLUMN}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, gap: 10 }}>
        <Skeleton width="80%" height={20} />
        <Skeleton width="45%" height={20} />
      </View>
      {head('38%', '82%')}
      {head('46%', '34%')}
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.xs, gap: 11 }}>
        <Skeleton width="94%" />
        <Skeleton width="100%" />
        <Skeleton width="88%" />
        <Skeleton width="97%" />
        <Skeleton width="62%" />
        <View style={{ height: space.sm }} />
        <Skeleton width="90%" />
        <Skeleton width="72%" />
      </View>
    </View>
  );
}
