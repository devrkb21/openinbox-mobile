// One conversation in the mail list: who wrote, when, the subject and a snippet, with a star to tap.
// Swipe right to archive (or back to the inbox), left to delete; long-press to select.
import { memo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View, type AccessibilityActionEvent } from 'react-native';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useDerivedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { Archive, Clock, Inbox, Mail, MailOpen, Paperclip, Star, StarOff, Trash2 } from 'lucide-react-native';
import type { ThreadSummary, View as MailView } from '@/api/types';
import { participantsLabel, shortDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { canTrash, moveAction, swipeAction, type SwipeAction, type SwipeChoice } from '@/lib/thread-list';
import { Avatar, HIT, Icon, IconButton, motion, radius, space, Tap, Txt, type LucideIcon } from '@/ui';

// What a swipe shows behind the row, and what a screen reader calls the same action.
const SWIPE: Record<SwipeAction, { word: string; label: string; icon: LucideIcon }> = {
  archive: { word: 'Archive', label: 'Archive', icon: Archive },
  inbox: { word: 'Inbox', label: 'Move to inbox', icon: Inbox },
  trash: { word: 'Trash', label: 'Delete', icon: Trash2 },
  read: { word: 'Read', label: 'Mark read', icon: MailOpen },
  unread: { word: 'Unread', label: 'Mark unread', icon: Mail },
  star: { word: 'Star', label: 'Star', icon: Star },
  unstar: { word: 'Unstar', label: 'Unstar', icon: StarOff },
};

const AVATAR = 40;
// Where the text starts, which is where the line between rows starts too.
export const ROW_TEXT_INSET = space.lg + AVATAR + space.md;

interface Props {
  thread: ThreadSummary;
  // The view the list shows ('allmail' for search results), which decides what swiping does.
  view: MailView;
  // What to show for when: the time under a day heading, a date otherwise.
  time: string;
  // A line under the row, when another conversation follows.
  divider: boolean;
  selected: boolean;
  // Some rows are selected: a tap toggles a row instead of opening it, and swiping is off.
  selecting: boolean;
  onPress: (thread: ThreadSummary) => void;
  // Long-press, or a tap on the avatar: selects the row, or unselects it.
  onSelect: (thread: ThreadSummary) => void;
  onStar: (thread: ThreadSummary) => void;
  // A swipe went through. Returns whether the row leaves the list; if not, it slides back.
  onSwipe: (thread: ThreadSummary, action: SwipeAction) => boolean;
  // What a swipe to the right and to the left is set to do (Settings).
  swipeRight: SwipeChoice;
  swipeLeft: SwipeChoice;
}

export const ThreadRow = memo(function ThreadRow({ thread, view, time, divider, selected, selecting, onPress, onSelect, onStar, onSwipe, swipeRight, swipeLeft }: Props) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const swipeable = useRef<SwipeableMethods>(null);
  const dragging = useRef(false);
  const unread = thread.unreadCount > 0;
  // The latest sender, who comes last in the participants.
  const sender = thread.participants[thread.participants.length - 1] ?? null;
  const move = moveAction(view);
  const trash = canTrash(view);
  // How far to drag before letting go acts. A quick flick counts too.
  const threshold = Math.min(width * 0.35, 180);
  // The page's own color reads on green and red in light and dark mode alike.
  const tones: Record<SwipeAction, { color: string; fg: string }> = {
    archive: { color: t.success, fg: t.surface },
    inbox: { color: t.primary, fg: t.primaryText },
    trash: { color: t.danger, fg: t.surface },
    read: { color: t.primary, fg: t.primaryText },
    unread: { color: t.primary, fg: t.primaryText },
    star: { color: t.star, fg: t.surface },
    unstar: { color: t.star, fg: t.surface },
  };
  // What each direction does to this conversation here; null when it does nothing.
  const right = swipeAction(swipeRight, view, thread);
  const left = swipeAction(swipeLeft, view, thread);

  const swiped = (direction: SwipeDirection) => {
    const action = direction === SwipeDirection.RIGHT ? right : left;
    if (!action || !onSwipe(thread, action)) swipeable.current?.close();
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

  // While rows are being selected a tap anywhere on the row selects, the star included.
  const pressStar = () => (selecting ? onSelect(thread) : onStar(thread));
  const starLabel = thread.starred ? 'Unstar' : 'Star';
  const starColor = thread.starred ? t.star : t.faint;
  const starFill = thread.starred ? t.star : undefined;

  return (
    <ReanimatedSwipeable
      ref={swipeable}
      enabled={!selecting}
      leftThreshold={threshold}
      rightThreshold={threshold}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={right ? (_progress, translation) => <SwipeBackdrop translation={translation} side="left" threshold={threshold} word={SWIPE[right].word} icon={SWIPE[right].icon} {...tones[right]} /> : undefined}
      renderRightActions={left ? (_progress, translation) => <SwipeBackdrop translation={translation} side="right" threshold={threshold} word={SWIPE[left].word} icon={SWIPE[left].icon} {...tones[left]} /> : undefined}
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
      {/* The color is on a view of its own: the press highlight replaces a pressable's background,
          and the row has to stay opaque over the swipe backdrop. */}
      <View style={{ backgroundColor: selected ? t.primarySoft : t.surface }}>
        <Tap
          scale={1}
          highlight={t.surface2}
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
          style={styles.row}
        >
          {unread ? <View style={[styles.dot, { backgroundColor: t.primary }]} /> : null}
          <Tap onPress={() => onSelect(thread)} hitSlop={6} scale={0.92} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Avatar person={sender} size={AVATAR} selected={selected} />
          </Tap>
          <View style={styles.body}>
            <View style={styles.line}>
              <Txt variant="body" weight={unread ? 'semibold' : 'medium'} numberOfLines={1} style={styles.shrink}>
                {participantsLabel(thread.participants)}
              </Txt>
              {thread.messageCount > 1 ? (
                <Txt variant="caption" color={t.faint}>
                  {thread.messageCount}
                </Txt>
              ) : null}
              <View style={styles.fill} />
              {thread.hasAttachments ? <Icon icon={Paperclip} size={14} color={t.faint} /> : null}
              <Txt variant="caption" weight={unread ? 'semibold' : 'regular'} color={unread ? t.primary : t.muted}>
                {time}
              </Txt>
            </View>
            <View style={styles.lower}>
              <View style={styles.text}>
                <Txt variant="callout" weight={unread ? 'semibold' : 'regular'} numberOfLines={1}>
                  {thread.subject || '(no subject)'}
                </Txt>
                {thread.snippet ? (
                  <Txt variant="callout" color={t.muted} numberOfLines={1}>
                    {thread.snippet}
                  </Txt>
                ) : null}
              </View>
              <View style={styles.star}>
                {Platform.OS === 'web' ? (
                  // A browser doesn't allow a button inside a button (the row), so here the star
                  // has no button role; the row's accessibility actions offer Star instead.
                  <Tap onPress={pressStar} hitSlop={4} scale={0.88} accessibilityLabel={starLabel} style={styles.starTap}>
                    <Icon icon={Star} size={20} color={starColor} fill={starFill} />
                  </Tap>
                ) : (
                  <IconButton icon={Star} label={starLabel} size={20} color={starColor} fill={starFill} onPress={pressStar} />
                )}
              </View>
            </View>
            {thread.snoozedUntil ? (
              <View style={[styles.pill, { backgroundColor: selected ? t.surface : t.surface2 }]}>
                <Icon icon={Clock} size={12} color={t.muted} />
                <Txt variant="caption" weight="medium" color={t.muted}>
                  {shortDate(thread.snoozedUntil)}
                </Txt>
              </View>
            ) : null}
          </View>
          {divider ? <View style={[styles.divider, { backgroundColor: t.border }]} /> : null}
        </Tap>
      </View>
    </ReanimatedSwipeable>
  );
});

// The color, icon and word behind a row being swiped. Both sides sit behind the row, so each shows
// only while the row moves its way. The icon grows with the drag and pops once letting go would
// act.
function SwipeBackdrop({ translation, side, threshold, word, icon, color, fg }: { translation: SharedValue<number>; side: 'left' | 'right'; threshold: number; word: string; icon: LucideIcon; color: string; fg: string }) {
  const sign = side === 'left' ? 1 : -1;
  const panel = useAnimatedStyle(() => ({ opacity: translation.get() * sign > 0 ? 1 : 0 }));
  const armed = useDerivedValue(() => withSpring(translation.get() * sign >= threshold ? 1 : 0, motion.press));
  const glyph = useAnimatedStyle(() => {
    const pulled = interpolate(translation.get() * sign, [0, threshold], [0.75, 1], Extrapolation.CLAMP);
    return { transform: [{ scale: pulled + armed.get() * 0.3 }] };
  });
  const label = useAnimatedStyle(() => ({ opacity: interpolate(translation.get() * sign, [threshold * 0.5, threshold], [0.6, 1], Extrapolation.CLAMP) }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.backdrop, { backgroundColor: color, flexDirection: side === 'left' ? 'row' : 'row-reverse' }, panel]}
    >
      <Animated.View style={glyph}>
        <Icon icon={icon} size={22} color={fg} strokeWidth={2} />
      </Animated.View>
      <Animated.View style={label}>
        <Txt variant="callout" weight="semibold" color={fg} numberOfLines={1}>
          {word}
        </Txt>
      </Animated.View>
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

const DOT = 8;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10 },
  // In the left margin, level with the middle of the avatar.
  dot: { position: 'absolute', left: (space.lg - DOT) / 2, top: 10 + (AVATAR - DOT) / 2, width: DOT, height: DOT, borderRadius: DOT / 2 },
  body: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
  lower: { flexDirection: 'row', alignItems: 'flex-start' },
  text: { flex: 1 },
  // A full-size target that takes little more room than the icon: it reaches into the row's
  // padding, so the star lines up with the time above it.
  star: { width: HIT - 4, height: 40, marginRight: -12, alignItems: 'flex-end', justifyContent: 'center' },
  starTap: { width: HIT, height: HIT, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill },
  divider: { position: 'absolute', left: ROW_TEXT_INSET, right: 0, bottom: 0, height: 1 },
  backdrop: { flex: 1, alignItems: 'center', gap: space.sm, paddingHorizontal: space.xl },
});
