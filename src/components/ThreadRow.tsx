// One conversation in the mail list: who wrote, the subject and a snippet, with a star to tap.
// Swipe right to archive (or back to the inbox), left to delete; long-press to select.
import { memo, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type AccessibilityActionEvent } from 'react-native';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import type { ThreadSummary, View as MailView } from '@/api/types';
import { threadAvatar } from '@/lib/avatar';
import { participantsLabel, shortDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { canTrash, moveAction, type MoveAction } from '@/lib/thread-list';

// Fixed rather than themed: white text has to stay readable on them in dark mode too.
const SWIPE: Record<MoveAction, { label: string; color: string }> = {
  archive: { label: 'Archive', color: '#15803d' },
  inbox: { label: 'Move to inbox', color: '#4f46e5' },
  trash: { label: 'Delete', color: '#dc2626' },
};

interface Props {
  thread: ThreadSummary;
  // The view the list shows ('allmail' for search results), which decides what swiping does.
  view: MailView;
  selected: boolean;
  // Some rows are selected: a tap toggles a row instead of opening it, and swiping is off.
  selecting: boolean;
  onPress: (thread: ThreadSummary) => void;
  // Long-press, or a tap on the avatar: selects the row, or unselects it.
  onSelect: (thread: ThreadSummary) => void;
  onStar: (thread: ThreadSummary) => void;
  // A swipe went through. Returns whether the row leaves the list; if not, it slides back.
  onSwipe: (thread: ThreadSummary, action: MoveAction) => boolean;
}

export const ThreadRow = memo(function ThreadRow({ thread, view, selected, selecting, onPress, onSelect, onStar, onSwipe }: Props) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const swipeable = useRef<SwipeableMethods>(null);
  const dragging = useRef(false);
  const unread = thread.unreadCount > 0;
  const avatar = threadAvatar(thread.participants);
  const move = moveAction(view);
  const trash = canTrash(view);
  // How far to drag before letting go acts. A quick flick counts too.
  const threshold = Math.min(width * 0.35, 180);
  const starColor = t.dark ? '#fbbf24' : '#d97706';

  const swiped = (direction: SwipeDirection) => {
    const action = direction === SwipeDirection.RIGHT ? move : 'trash';
    if (!onSwipe(thread, action)) swipeable.current?.close();
  };

  // Swiping and the star can't be reached with a screen reader, so the row offers them as actions.
  const actions = selecting
    ? []
    : [
        { name: 'select', label: 'Select' },
        { name: 'move', label: SWIPE[move].label },
        ...(trash ? [{ name: 'trash', label: SWIPE.trash.label }] : []),
        { name: 'star', label: thread.starred ? 'Unstar' : 'Star' },
      ];
  const onAction = (e: AccessibilityActionEvent) => {
    const name = e.nativeEvent.actionName;
    if (name === 'select') onSelect(thread);
    else if (name === 'move') onSwipe(thread, move);
    else if (name === 'trash') onSwipe(thread, 'trash');
    else if (name === 'star') onStar(thread);
  };

  // Letting go of a swipe can also count as a tap (in a browser): taps from a swipe are ignored,
  // until a moment after the row was let go.
  const startDrag = () => {
    dragging.current = true;
  };
  const endDrag = () => {
    setTimeout(() => {
      dragging.current = false;
    }, 300);
  };

  return (
    <ReanimatedSwipeable
      ref={swipeable}
      enabled={!selecting}
      leftThreshold={threshold}
      rightThreshold={threshold}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={(_progress, translation) => <SwipeBackdrop translation={translation} side="left" threshold={threshold} {...SWIPE[move]} />}
      renderRightActions={trash ? (_progress, translation) => <SwipeBackdrop translation={translation} side="right" threshold={threshold} {...SWIPE.trash} /> : undefined}
      // The haptic goes with the release, when the row starts sliding away; the action runs once
      // it is out of sight, so the row doesn't vanish mid-slide.
      onSwipeableOpenStartDrag={startDrag}
      onSwipeableCloseStartDrag={startDrag}
      onSwipeableWillOpen={() => {
        haptics.tap();
        endDrag();
      }}
      onSwipeableWillClose={endDrag}
      onSwipeableOpen={swiped}
    >
      <Pressable
        onPress={() => {
          if (!dragging.current) onPress(thread);
        }}
        onLongPress={() => onSelect(thread)}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={describe(thread)}
        accessibilityHint={selecting ? 'Selects or unselects this conversation' : undefined}
        accessibilityState={selecting ? { selected } : undefined}
        accessibilityActions={actions}
        onAccessibilityAction={onAction}
        style={({ pressed }) => [styles.row, { backgroundColor: selected ? `${t.primary}29` : pressed ? t.surface2 : t.surface }]}
      >
        {unread && <View style={[styles.dot, { backgroundColor: t.primary }]} />}
        <Pressable onPress={() => onSelect(thread)} hitSlop={6} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.avatar, { backgroundColor: selected ? t.primary : avatar.color }]}>
            <Text style={styles.avatarText} allowFontScaling={false}>
              {selected ? '✓' : avatar.initials}
            </Text>
          </View>
        </Pressable>
        <View style={styles.body}>
          <View style={styles.line}>
            <Text numberOfLines={1} style={[styles.from, { color: t.text, fontWeight: unread ? '700' : '500' }]}>
              {participantsLabel(thread.participants)}
              {thread.messageCount > 1 ? <Text style={{ color: t.muted, fontWeight: '400' }}>{`  ${thread.messageCount}`}</Text> : null}
            </Text>
            {thread.hasAttachments ? <Text style={styles.clip}>📎</Text> : null}
            <Text style={[styles.date, { color: unread ? t.primary : t.muted, fontWeight: unread ? '700' : '400' }]}>{shortDate(thread.lastMessageAt)}</Text>
          </View>
          <View style={[styles.line, { alignItems: 'flex-start' }]}>
            <View style={styles.text}>
              <Text numberOfLines={1} style={[styles.subject, { color: t.text, fontWeight: unread ? '700' : '400' }]}>
                {thread.subject || '(no subject)'}
              </Text>
              <Text numberOfLines={2} style={[styles.snippet, { color: t.muted }]}>
                {thread.snippet}
              </Text>
            </View>
            <Pressable
              onPress={() => onStar(thread)}
              disabled={selecting}
              hitSlop={8}
              // A browser doesn't allow a button inside a button (the row); the row's accessibility
              // actions offer Star there.
              accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
              accessibilityLabel={thread.starred ? 'Unstar' : 'Star'}
              style={({ pressed }) => [styles.star, { opacity: pressed ? 0.5 : 1 }]}
            >
              <Text style={[styles.starText, { color: thread.starred ? starColor : t.faint }]}>{thread.starred ? '★' : '☆'}</Text>
            </Pressable>
          </View>
          {thread.snoozedUntil ? (
            <View style={[styles.pill, { backgroundColor: t.surface2 }]}>
              <Text style={[styles.pillText, { color: t.muted }]}>Snoozed until {shortDate(thread.snoozedUntil)}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
});

// The color and label behind a row being swiped. Both sides sit behind the row, so each shows
// only while the row moves its way. The label brightens as the drag nears the point where letting
// go acts.
function SwipeBackdrop({ translation, side, threshold, label, color }: { translation: SharedValue<number>; side: 'left' | 'right'; threshold: number; label: string; color: string }) {
  const sign = side === 'left' ? 1 : -1;
  const panel = useAnimatedStyle(() => ({ opacity: translation.get() * sign > 0 ? 1 : 0 }));
  const text = useAnimatedStyle(() => ({ opacity: interpolate(translation.get() * sign, [threshold * 0.5, threshold], [0.55, 1], Extrapolation.CLAMP) }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.backdrop, { backgroundColor: color, alignItems: side === 'left' ? 'flex-start' : 'flex-end' }, panel]}
    >
      <Animated.Text numberOfLines={1} style={[styles.backdropText, text]}>
        {label}
      </Animated.Text>
    </Animated.View>
  );
}

// What a screen reader says for the row.
function describe(thread: ThreadSummary): string {
  return [
    thread.unreadCount > 0 ? 'Unread' : null,
    participantsLabel(thread.participants),
    thread.subject || '(no subject)',
    thread.snippet,
    shortDate(thread.lastMessageAt),
    thread.messageCount > 1 ? `${thread.messageCount} messages` : null,
    thread.starred ? 'Starred' : null,
    thread.hasAttachments ? 'Has attachments' : null,
    thread.snoozedUntil ? `Snoozed until ${shortDate(thread.snoozedUntil)}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

// Where the text starts, for the line between rows.
export const ROW_TEXT_INSET = 18 + 40 + 12;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingLeft: 18, paddingRight: 10, paddingVertical: 12 },
  // In the left margin, level with the sender's name.
  dot: { position: 'absolute', left: 5, top: 18, width: 8, height: 8, borderRadius: 4 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  body: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { flex: 1, gap: 2 },
  from: { flex: 1, fontSize: 15 },
  clip: { fontSize: 12 },
  date: { fontSize: 12 },
  subject: { fontSize: 14 },
  snippet: { fontSize: 13, lineHeight: 18 },
  star: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  starText: { fontSize: 20 },
  pill: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  pillText: { fontSize: 12 },
  backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
  backdropText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
