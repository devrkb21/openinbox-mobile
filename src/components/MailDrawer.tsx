// The drawer that slides in from the left of the mail list: the accounts on this phone, the
// mailboxes, the views (Inbox, Starred, …), and the way to Settings. It closes on a tap outside,
// a swipe to the left, and Android's back button.
import { useEffect } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Archive, AtSign, Check, Clock, FileText, Inbox, Mails, Send, Settings, Shield, ShieldAlert, Star, Trash2, UserPlus, Users } from 'lucide-react-native';
import type { Mailbox, View as MailView } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { useMe } from '@/accounts/useMe';
import { haptics } from '@/lib/haptics';
import { DRAWER_VIEWS, VIEW_TITLES } from '@/lib/mail-list';
import { useTheme } from '@/lib/theme';
import { Avatar, Icon, motion, radius, shadow, space, Tap, Txt, type LucideIcon } from '@/ui';

const VIEW_ICONS: Record<MailView, LucideIcon> = {
  inbox: Inbox,
  starred: Star,
  snoozed: Clock,
  sent: Send,
  drafts: FileText,
  archive: Archive,
  allmail: Mails,
  spam: ShieldAlert,
  trash: Trash2,
};

// The panel reaches this far past the left edge of the screen, so the small overshoot of the
// spring as it opens shows more panel rather than a gap.
const BLEED = 24;
const ITEM_HEIGHT = 48;

interface Props {
  open: boolean;
  onClose: () => void;
  view: MailView;
  mailbox: number | 'all';
  mailboxes: Mailbox[] | undefined;
  onView: (view: MailView) => void;
  onMailbox: (mailbox: number | 'all') => void;
  // Another account on this phone was picked.
  onAccount: (id: string) => void;
}

export function MailDrawer({ open, onClose, view, mailbox, mailboxes, onView, onMailbox, onAccount }: Props) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screen } = useWindowDimensions();
  const { accounts, active } = useAccounts();
  const { canAdmin } = useMe();
  const width = Math.min(screen * 0.86, 340);
  // 0 closed, 1 open. The panel and the scrim both follow it, so they never drift apart.
  const progress = useSharedValue(0);
  const dragFrom = useSharedValue(0);

  useEffect(() => {
    // Closing must not bounce back into view. A spring started mid-flight carries on at the speed
    // the drawer already has, so letting go of a swipe and this settle are one movement.
    progress.set(withSpring(open ? 1 : 0, { ...motion.sheet, overshootClamping: !open, reduceMotion: ReduceMotion.System }));
  }, [open, progress]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);

  const pan = usePanGesture({
    enabled: open,
    // Sideways only, so the drawer's own list still scrolls.
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onActivate: () => {
      'worklet';
      dragFrom.set(progress.get());
    },
    onUpdate: (e) => {
      'worklet';
      progress.set(Math.min(1, Math.max(0, dragFrom.get() + e.translationX / width)));
    },
    onDeactivate: (e) => {
      'worklet';
      // Where the drawer would come to rest if it kept going: a quick flick closes it from
      // anywhere, a slow drag has to pass halfway.
      const rest = progress.get() + (e.velocityX * 0.499) / width;
      const velocity = e.velocityX / width;
      if (rest < 0.5) {
        progress.set(withSpring(0, { ...motion.sheet, velocity, overshootClamping: true, reduceMotion: ReduceMotion.System }));
        scheduleOnRN(onClose);
      } else {
        progress.set(withSpring(1, { ...motion.sheet, velocity, reduceMotion: ReduceMotion.System }));
      }
    },
  });

  // Out of the layout entirely once closed, so nothing in it can be focused or read out.
  const root = useAnimatedStyle(() => ({ display: progress.get() < 0.001 ? 'none' : 'flex' }));
  const scrim = useAnimatedStyle(() => ({ opacity: Math.min(1, progress.get()) }));
  const panel = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.get() - 1) * width }] }));

  const go = (path: '/settings' | '/admin' | '/welcome') => {
    onClose();
    router.push(path);
  };
  const pick = (act: () => void) => {
    haptics.select();
    act();
    onClose();
  };

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <Animated.View accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, styles.root, { pointerEvents: open ? 'auto' : 'none' }, root]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.scrim }, scrim]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} style={styles.fill} />
        </Animated.View>
        <Animated.View accessibilityViewIsModal style={[styles.panel, { width: width + BLEED, backgroundColor: t.surface }, shadow(2), panel]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.lg }}>
            <Heading>Accounts</Heading>
            {accounts.map((a) => {
              const on = a.id === active?.id;
              return (
                <Tap
                  key={a.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${a.name || a.email}, ${a.email}`}
                  accessibilityState={{ selected: on }}
                  scale={1}
                  highlight={t.surface2}
                  onPress={() => pick(() => onAccount(a.id))}
                  style={styles.account}
                >
                  <Avatar person={a} size={40} />
                  <View style={styles.fill}>
                    <Txt variant="body" weight={on ? 'semibold' : 'medium'} numberOfLines={1}>
                      {a.name || a.email}
                    </Txt>
                    <Txt variant="caption" color={t.muted} numberOfLines={1}>
                      {a.email}
                    </Txt>
                  </View>
                  {on ? <Icon icon={Check} size={20} color={t.primary} strokeWidth={2.25} /> : null}
                </Tap>
              );
            })}
            {(mailboxes?.length ?? 0) > 1 ? (
              <>
                <Rule />
                <Heading>Mailboxes</Heading>
                <Item icon={Mails} label="All inboxes" active={mailbox === 'all'} onPress={() => pick(() => onMailbox('all'))} />
                {mailboxes!.map((b) => (
                  <Item key={b.id} icon={b.kind === 'shared' ? Users : AtSign} label={b.address} active={mailbox === b.id} onPress={() => pick(() => onMailbox(b.id))} />
                ))}
              </>
            ) : null}
            <Rule />
            {DRAWER_VIEWS.map((v) => (
              <Item key={v} icon={VIEW_ICONS[v]} label={VIEW_TITLES[v]} active={view === v} onPress={() => pick(() => onView(v))} />
            ))}
            <Rule />
            <Item icon={Settings} label="Settings" onPress={() => go('/settings')} />
            {canAdmin ? <Item icon={Shield} label="Administration" onPress={() => go('/admin')} /> : null}
            <Item icon={UserPlus} label="Add account" onPress={() => go('/welcome')} />
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

function Heading({ children }: { children: string }) {
  const t = useTheme();
  return (
    <Txt variant="overline" color={t.faint} accessibilityRole="header" style={styles.heading}>
      {children}
    </Txt>
  );
}

function Rule() {
  const t = useTheme();
  return <View style={[styles.rule, { backgroundColor: t.border }]} />;
}

// One line of the drawer. The one in use is tinted.
function Item({ icon, label, active, onPress }: { icon: LucideIcon; label: string; active?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    // The tint is on a view of its own: the press highlight replaces a pressable's background.
    <View style={[styles.itemWrap, { backgroundColor: active ? t.primarySoft : 'transparent' }]}>
      <Tap accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} scale={1} highlight={active ? t.primarySoft : t.surface2} onPress={onPress} style={styles.item}>
        <Icon icon={icon} size={20} color={active ? t.primarySoftText : t.muted} />
        <Txt variant="body" weight={active ? 'semibold' : 'medium'} color={active ? t.primarySoftText : t.text} numberOfLines={1} style={styles.fill}>
          {label}
        </Txt>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  // Above the list, the compose button and the selection bar.
  root: { zIndex: 10 },
  fill: { flex: 1 },
  panel: { position: 'absolute', top: 0, bottom: 0, left: -BLEED, paddingLeft: BLEED, borderTopRightRadius: radius.xl, borderBottomRightRadius: radius.xl },
  heading: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm },
  rule: { height: 1, marginVertical: space.sm, marginHorizontal: space.xl },
  account: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingHorizontal: space.xl, paddingVertical: space.sm },
  itemWrap: { marginHorizontal: space.sm, borderRadius: radius.md, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: ITEM_HEIGHT, paddingHorizontal: space.md },
});
