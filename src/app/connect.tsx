// Connecting with an Inbox API key, for an OpenInbox that can't connect phones by code yet, or for
// someone who'd rather create the key themselves.
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { CircleAlert, ClipboardPaste } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, checkServer, normalizeServer } from '@/api/client';
import { useAccounts } from '@/accounts/AccountProvider';
import { haptics } from '@/lib/haptics';
import { openMail } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';
import { AppBar, Button, Field, Icon, radius, space, Txt } from '@/ui';

const STEPS = [
  'In OpenInbox on your computer, open Settings, then API keys.',
  'Create a key with Read, Send and Modify, and name it after this phone.',
  "Paste it here. It is kept in this phone's secure storage.",
];

// What went wrong, and whether it's about the key (shown under the key field) or not (a banner).
interface Problem {
  message: string;
  key: boolean;
}

function Steps() {
  const t = useTheme();
  return (
    <View style={{ gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: t.surface2 }}>
      {STEPS.map((text, i) => (
        <View key={text} accessible accessibilityLabel={`Step ${i + 1}: ${text}`} style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Txt variant="caption" weight="semibold" color={t.muted}>
              {i + 1}
            </Txt>
          </View>
          <Txt variant="callout" style={{ flex: 1 }}>
            {text}
          </Txt>
        </View>
      ))}
    </View>
  );
}

export default function Connect() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ server?: string }>();
  const { connect } = useAccounts();
  const [server, setServer] = useState(params.server ?? '');
  const [key, setKey] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const complete = !!server.trim() && !!key.trim();

  const submit = async () => {
    if (busy || !complete) return;
    setProblem(null);
    setBusy(true);
    try {
      const target = normalizeServer(server);
      await checkServer(target);
      await connect(target, key.trim());
      haptics.success();
      openMail();
    } catch (e) {
      haptics.warning();
      const refused = e instanceof ApiError && e.status === 401;
      setProblem({ key: refused, message: refused ? 'The server refused this key. Check that it was copied completely and is not expired.' : e instanceof ApiError ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    setKey((await Clipboard.getStringAsync()).trim());
    setProblem((p) => (p?.key ? null : p));
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.surface }}>
      <AppBar title="Use an API key" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + space.xl, gap: space.xl, maxWidth: 560, width: '100%', alignSelf: 'center' }}
        >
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
          <Steps />
          <Field
            label="API key"
            placeholder="oik_…"
            value={key}
            onChangeText={(v) => {
              setKey(v);
              if (problem?.key) setProblem(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            error={problem?.key ? problem.message : undefined}
            // The field's own padding is wider than the gap a button wants from its edge.
            right={<Button title="Paste" kind="secondary" size="sm" icon={ClipboardPaste} onPress={() => void paste()} style={{ marginRight: -space.xs - 2 }} />}
          />
          {problem && !problem.key ? (
            <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: t.dangerSoft }}>
              <Icon icon={CircleAlert} size={18} color={t.danger} />
              <Txt variant="callout" color={t.danger} style={{ flex: 1 }}>
                {problem.message}
              </Txt>
            </View>
          ) : null}
          <Button title="Connect" onPress={() => void submit()} loading={busy} disabled={!complete} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
