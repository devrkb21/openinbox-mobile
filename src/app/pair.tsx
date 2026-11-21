// Connecting with a code from OpenInbox: the one in a scanned QR code (or an openinbox://pair link,
// which opens this screen directly), or the short code typed by hand. The phone then waits for the
// person to click Allow in OpenInbox, and saves the key it gets.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ApiError, normalizeServer } from '@/api/client';
import { claimPairing, formatShortCode, waitForApproval } from '@/api/pairing';
import { useAccounts } from '@/accounts/AccountProvider';
import { Button, ErrorText, Field } from '@/components/ui';
import { thisDevice } from '@/lib/device';
import { openMail } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';

type Phase = { kind: 'form' } | { kind: 'claiming' } | { kind: 'waiting'; server: string } | { kind: 'connecting' } | { kind: 'failed'; message: string };

const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : String(e));

export default function Pair() {
  const t = useTheme();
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
          openMail();
        } else if (outcome.status === 'denied') {
          setPhase({ kind: 'failed', message: 'OpenInbox turned this phone away. If that was a mistake, get a new code and try again.' });
        } else {
          setPhase({ kind: 'failed', message: 'The code expired before this phone was allowed. Get a new one in OpenInbox and try again.' });
        }
      } catch (e) {
        if (signal.aborted) return;
        setPhase({ kind: 'failed', message: messageOf(e) });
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

  const submit = () => {
    setPhase({ kind: 'claiming' });
    void pair(server, { shortCode: code });
  };

  if (phase.kind === 'claiming' || phase.kind === 'connecting') {
    return (
      <View style={[styles.center, { backgroundColor: t.bg }]}>
        <ActivityIndicator color={t.primary} />
        <Text style={[styles.text, { color: t.muted }]}>{phase.kind === 'claiming' ? 'Checking the code…' : 'Connected. Opening your mail…'}</Text>
      </View>
    );
  }
  if (phase.kind === 'waiting') {
    return (
      <View style={[styles.center, { backgroundColor: t.bg }]}>
        <ActivityIndicator color={t.primary} size="large" />
        <Text style={[styles.title, { color: t.text }]}>Allow this phone in OpenInbox</Text>
        <Text style={[styles.text, { color: t.muted }]}>
          On your computer, OpenInbox asks whether {device.name} may connect. Click Allow there, and this phone opens your mail.
        </Text>
        <Text style={[styles.server, { color: t.faint }]}>{phase.server.replace(/^https:\/\//, '')}</Text>
        <Button title="Cancel" kind="secondary" onPress={() => router.back()} style={styles.wide} />
      </View>
    );
  }
  if (phase.kind === 'failed') {
    return (
      <View style={[styles.center, { backgroundColor: t.bg }]}>
        <Text style={[styles.title, { color: t.text }]}>Not connected</Text>
        <ErrorText>{phase.message}</ErrorText>
        {Platform.OS !== 'web' && <Button title="Scan a new code" onPress={() => router.replace('/scan')} style={styles.wide} />}
        <Button title="Type a code" kind={Platform.OS === 'web' ? 'primary' : 'secondary'} onPress={() => setPhase({ kind: 'form' })} style={styles.wide} />
      </View>
    );
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={[styles.text, { color: t.muted, textAlign: 'left' }]}>
          In OpenInbox on your computer, open Settings → Devices and click Connect a phone. Type the server and the code shown under the QR code.
        </Text>
        <Field
          label="Server"
          placeholder="mail.example.com"
          value={server}
          onChangeText={setServer}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          hint="The address you open OpenInbox at in your browser."
        />
        <Field
          label="Code"
          placeholder="ABCD-EFGH"
          value={code}
          onChangeText={(v) => setCode(formatShortCode(v))}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={submit}
          style={styles.code}
        />
        <Button title="Connect" onPress={submit} disabled={!server.trim() || code.replace('-', '').length !== 8} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  text: { fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 420 },
  server: { fontSize: 13 },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 20, letterSpacing: 2, textAlign: 'center' },
  wide: { alignSelf: 'stretch', maxWidth: 360, width: '100%', marginHorizontal: 'auto' },
});
