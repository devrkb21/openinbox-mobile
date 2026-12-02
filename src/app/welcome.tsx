// First screen: connect this phone to an OpenInbox server, by scanning the QR code OpenInbox shows
// on the computer, by typing the short code under it, or with an API key.
import { useEffect, useId, type ReactNode } from 'react';
import { Platform, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Keyboard, Monitor, QrCode, ScanLine, Settings, X, type LucideIcon } from 'lucide-react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useAccounts } from '@/accounts/AccountProvider';
import { Logo } from '@/components/Logo';
import { useTheme } from '@/lib/theme';
import { Button, goBack, Icon, IconButton, radius, space, Txt } from '@/ui';

// The web build has no barcode scanner to rely on; it types the code instead.
const CAN_SCAN = Platform.OS !== 'web';

const STEPS: { icon: LucideIcon; text: string }[] = [
  { icon: Monitor, text: 'Open OpenInbox on your computer.' },
  { icon: Settings, text: 'Go to Settings, then Devices, and click Connect a phone.' },
  { icon: QrCode, text: CAN_SCAN ? 'Scan the code it shows.' : 'Type the code it shows.' },
];

// The entrance: four groups, each a moment after the last, done in under 400 ms.
const RISE = 240;
const STAGGER = 45;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

// Fades its children in while they rise a little. With reduced motion it only fades.
function Rise({ order, style, children }: { order: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withDelay(order * STAGGER, withTiming(1, { duration: RISE, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never));
  }, [shown, order]);
  const animated = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: reduced ? 0 : (1 - shown.get()) * 12 }],
  }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

// A soft light behind the logo, in the accent color.
function Glow({ size }: { size: number }) {
  const t = useTheme();
  const id = `glow${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width={size} height={size} pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0 }}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={t.primary} stopOpacity={t.dark ? 0.5 : 0.3} />
          <Stop offset="1" stopColor={t.primary} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

function Step({ number, icon, text, first }: { number: number; icon: LucideIcon; text: string; first: boolean }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`Step ${number}: ${text}`}>
      {first ? null : <View style={{ height: 1, backgroundColor: t.border, marginLeft: space.lg + 14 + space.md + 36 + space.md }} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
        <Txt variant="callout" weight="semibold" color={t.faint} style={{ width: 14 }}>
          {number}
        </Txt>
        <View style={{ width: 36, height: 36, borderRadius: radius.sm + 2, backgroundColor: t.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon icon={icon} size={18} color={t.primarySoftText} />
        </View>
        <Txt variant="callout" weight="medium" style={{ flex: 1 }}>
          {text}
        </Txt>
      </View>
    </View>
  );
}

export default function Welcome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { accounts } = useAccounts();
  // Small phones get a smaller logo and tighter gaps, so everything fits without scrolling.
  const compact = height < 700;
  const logo = compact ? 68 : 88;
  const glow = logo * 3;
  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <LinearGradient pointerEvents="none" colors={[t.primarySoft, t.surface] as const} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '58%' }} />
      <ScrollView
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.lg, paddingHorizontal: space.xxl }}
      >
        <View style={{ flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
          <View style={{ flexGrow: 1, justifyContent: 'center', paddingVertical: compact ? space.lg : space.xxl, gap: compact ? space.xl : space.xxxl }}>
            <View style={{ alignItems: 'center', gap: compact ? space.md : space.lg }}>
              {/* The box is as big as the glow, so the fade never clips it; the margin gives the space back. */}
              <Rise order={0} style={{ width: glow, height: glow, margin: -(glow - logo) / 2, alignItems: 'center', justifyContent: 'center' }}>
                <Glow size={glow} />
                <Logo size={logo} />
              </Rise>
              <Rise order={1} style={{ alignItems: 'center', gap: space.xs }}>
                <Txt variant="display" align="center" accessibilityRole="header">
                  OpenInbox
                </Txt>
                <Txt variant="body" color={t.muted} align="center" style={{ maxWidth: 300 }}>
                  Your own email, on your own domains. Connect this phone to read and send mail here.
                </Txt>
              </Rise>
            </View>
            <Rise order={2} style={{ backgroundColor: t.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
              {STEPS.map((s, i) => (
                <Step key={s.text} number={i + 1} icon={s.icon} text={s.text} first={i === 0} />
              ))}
            </Rise>
          </View>
          <Rise order={3} style={{ gap: space.sm }}>
            {CAN_SCAN ? <Button title="Scan QR code" icon={ScanLine} onPress={() => router.push('/scan')} /> : null}
            <Button title="Enter code manually" icon={Keyboard} kind={CAN_SCAN ? 'secondary' : 'primary'} onPress={() => router.push('/pair')} />
            <Button title="Use an API key" kind="ghost" size="md" onPress={() => router.push('/connect')} />
          </Rise>
        </View>
      </ScrollView>
      {accounts.length > 0 ? (
        // Adding another account: a way back to the mail that's already here.
        <View style={{ position: 'absolute', top: insets.top + 6, left: space.xs }}>
          <IconButton icon={X} label="Close" onPress={goBack} />
        </View>
      ) : null}
    </View>
  );
}
