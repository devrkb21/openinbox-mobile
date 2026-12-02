// Connecting with a code from OpenInbox: the one in a scanned QR code (or an openinbox://pair link,
// which opens this screen directly), or the short code typed by hand. The phone then waits for the
// person to click Allow in OpenInbox, and saves the key it gets.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ScanLine, Smartphone, Unplug } from 'lucide-react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, normalizeServer } from '@/api/client';
import { claimPairing, formatShortCode, waitForApproval } from '@/api/pairing';
import { useAccounts } from '@/accounts/AccountProvider';
import { thisDevice } from '@/lib/device';
import { haptics } from '@/lib/haptics';
import { openMail } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';
import { AppBar, Button, EmptyState, Field, font, Icon, space, Txt } from '@/ui';

type Phase =
  | { kind: 'form' }
  | { kind: 'claiming' }
  | { kind: 'waiting'; server: string }
  | { kind: 'connecting' }
  | { kind: 'connected' }
  // `keyFor` is set when this OpenInbox can't pair by code, so an API key is the way in.
  | { kind: 'failed'; message: string; keyFor?: string };

const CAN_SCAN = Platform.OS !== 'web';
// How long the check stays before the mail opens: enough to see it, not enough to wait for.
const CONNECTED_FOR = 650;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : String(e));
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Back, or the start of the app when this screen was opened by a link.
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

// This phone, with a ring spreading out from it while it waits to be allowed.
function WaitingDevice() {
  const t = useTheme();
  const ring = useSharedValue(0);
  useEffect(() => {
    ring.set(withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false));
  }, [ring]);
  // With reduced motion the ring doesn't run, and ends up invisible.
  const animated = useAnimatedStyle(() => ({ opacity: (1 - ring.get()) * 0.3, transform: [{ scale: 1 + ring.get() * 0.75 }] }));
  return (
    <View style={{ width: 168, height: 168, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', top: 36, left: 36, width: 96, height: 96, borderRadius: 48, backgroundColor: t.primary }, animated]} />
      <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: t.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon icon={Smartphone} size={40} color={t.primary} strokeWidth={1.5} />
      </View>
    </View>
  );
}

// The check that says the phone is connected: it settles in rather than appearing from nothing.
function ConnectedCheck() {
  const t = useTheme();
  const reduced = useReducedMotion();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
  }, [shown]);
  const animated = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ scale: reduced ? 1 : 0.9 + shown.get() * 0.1 }] }));
  return (
    <Animated.View style={[{ width: 80, height: 80, borderRadius: 40, backgroundColor: t.successSoft, alignItems: 'center', justifyContent: 'center' }, animated]}>
      <Icon icon={Check} size={36} color={t.success} strokeWidth={2.25} />
    </Animated.View>
  );
}

// A screen with one thing in the middle and, sometimes, a button at the bottom.
function Stage({ bar, children, footer }: { bar: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      {bar}
      <View accessibilityLiveRegion="polite" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxxl, gap: space.md }}>
        {children}
      </View>
      <View style={{ paddingHorizontal: space.xxl, paddingTop: space.lg, paddingBottom: insets.bottom + space.lg, minHeight: 56 + insets.bottom }}>
        {footer ? <View style={{ width: '100%', maxWidth: 360, alignSelf: 'center' }}>{footer}</View> : null}
      </View>
    </View>
  );
}

export default function Pair() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ server?: string; code?: string }>();
  const { connect } = useAccounts();
  const device = useMemo(() => thisDevice(), []);
  const link = useMemo(() => (params.server && params.code ? { server: params.server, code: params.code } : null), [params.server, params.code]);
  const [phase, setPhase] = useState<Phase>(() => (link ? { kind: 'claiming' } : { kind: 'form' }));
  const [server, setServer] = useState(params.server ?? '');
  const [code, setCode] = useState('');

  // Stop asking the server once this screen is left.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const pair = useCallback(
    async (address: string, input: { code: string } | { shortCode: string }) => {
      const signal = {
        get aborted() {
          return !alive.current;
        },
      };
      try {
        const target = normalizeServer(address);
        const claim = await claimPairing(target, input, device);
        if (signal.aborted) return;
        setPhase({ kind: 'waiting', server: target });
        const outcome = await waitForApproval(target, claim, { signal });
        if (outcome.status === 'approved') {
          setPhase({ kind: 'connecting' });
          await connect(target, outcome.token);
          haptics.success();
          setPhase({ kind: 'connected' });
          await pause(CONNECTED_FOR);
          openMail();
        } else if (outcome.status === 'denied') {
          haptics.warning();
          setPhase({ kind: 'failed', message: 'OpenInbox turned this phone away. If that was a mistake, get a new code and try again.' });
        } else {
          haptics.warning();
          setPhase({ kind: 'failed', message: 'The code expired before this phone was allowed. Get a new one in OpenInbox and try again.' });
        }
      } catch (e) {
        if (signal.aborted) return;
        haptics.warning();
        setPhase({ kind: 'failed', message: messageOf(e), keyFor: e instanceof ApiError && e.code === 'pairing_unsupported' ? address : undefined });
      }
    },
    [connect, device],
  );

  // A scanned code (or an openinbox://pair link) is claimed straight away, once.
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!link || started.current === link.code) return;
    started.current = link.code;
    void pair(link.server, { code: link.code });
  }, [link, pair]);

  const complete = !!server.trim() && code.replace('-', '').length === 8;
  const submit = () => {
    if (!complete) return;
    setPhase({ kind: 'claiming' });
    void pair(server, { shortCode: code });
  };

  if (phase.kind === 'claiming' || phase.kind === 'connecting') {
    return (
      <Stage bar={phase.kind === 'claiming' ? <AppBar back="close" onBack={leave} /> : <AppBar back="none" />}>
        <ActivityIndicator color={t.primary} />
        <Txt variant="callout" color={t.muted} align="center">
          {phase.kind === 'claiming' ? 'Checking the code…' : 'Connecting…'}
        </Txt>
      </Stage>
    );
  }
  if (phase.kind === 'connected') {
    return (
      <Stage bar={<AppBar back="none" />}>
        <ConnectedCheck />
        <Txt variant="title" align="center" style={{ marginTop: space.sm }}>
          Connected
        </Txt>
        <Txt variant="callout" color={t.muted} align="center">
          Opening your mail…
        </Txt>
      </Stage>
    );
  }
  if (phase.kind === 'waiting') {
    return (
      <Stage bar={<AppBar back="close" onBack={leave} />} footer={<Button title="Cancel" kind="secondary" onPress={leave} />}>
        <WaitingDevice />
        <Txt variant="title" align="center" accessibilityRole="header">
          Allow this phone in OpenInbox
        </Txt>
        <Txt variant="body" color={t.muted} align="center" style={{ maxWidth: 340 }}>
          On your computer, OpenInbox asks whether{' '}
          <Txt variant="body" weight="semibold">
            {device.name}
          </Txt>{' '}
          may connect. Click Allow there, and this phone opens your mail.
        </Txt>
        <Txt variant="caption" color={t.faint} align="center" numberOfLines={1} style={{ marginTop: space.xs }}>
          {phase.server.replace(/^https:\/\//, '')}
        </Txt>
      </Stage>
    );
  }
  if (phase.kind === 'failed') {
    const keyFor = phase.keyFor;
    return (
      <View style={{ flex: 1, backgroundColor: t.surface }}>
        <AppBar back="close" onBack={leave} />
        <View style={{ flex: 1, justifyContent: 'center', paddingBottom: insets.bottom + space.xxxl }}>
          <EmptyState
            icon={Unplug}
            tone="danger"
            title="Not connected"
            text={phase.message}
            action={
              <View accessibilityLiveRegion="polite" style={{ gap: space.sm }}>
                {CAN_SCAN ? <Button title="Scan a new code" icon={ScanLine} onPress={() => router.replace('/scan')} /> : null}
                <Button title="Enter a code" kind={CAN_SCAN ? 'secondary' : 'primary'} onPress={() => setPhase({ kind: 'form' })} />
                {keyFor !== undefined ? <Button title="Use an API key" kind="ghost" size="md" onPress={() => router.replace({ pathname: '/connect', params: { server: keyFor } })} /> : null}
              </View>
            }
          />
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <AppBar title="Enter code" onBack={leave} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + space.xl, gap: space.xl, maxWidth: 560, width: '100%', alignSelf: 'center' }}
        >
          <Txt variant="body" color={t.muted}>
            In OpenInbox on your computer, open Settings, then Devices, and click Connect a phone. Type the server and the code shown under the QR code.
          </Txt>
          <Field
            label="Server"
            placeholder="mail.example.com"
            value={server}
            onChangeText={setServer}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="next"
            hint="The address you open OpenInbox at in your browser."
          />
          <Field
            label="Code"
            placeholder="ABCD-EFGH"
            value={code}
            onChangeText={(v) => setCode(formatShortCode(v))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="go"
            onSubmitEditing={submit}
            hint="The eight characters under the QR code."
            style={{ fontFamily: font.mono, fontSize: 24, letterSpacing: 3, textAlign: 'center', paddingVertical: space.lg }}
          />
          <Button title="Connect" onPress={submit} disabled={!complete} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
