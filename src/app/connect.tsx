// Connecting this phone to the server. Until OpenInbox can pair a phone by QR code or browser
// sign-in (sums001/OpenInbox#49), it connects with an Inbox API key.
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { ApiError } from '@/api/client';
import { useAccounts } from '@/accounts/AccountProvider';
import { Button, ErrorText, Field } from '@/components/ui';
import { useTheme } from '@/lib/theme';

export default function Connect() {
  const t = useTheme();
  const { server } = useLocalSearchParams<{ server: string }>();
  const { connect } = useAccounts();
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await connect(server, key);
      router.replace('/inbox');
    } catch (e) {
      setError(e instanceof ApiError ? (e.status === 401 ? 'The server refused this key. Check that it was copied completely and is not expired.' : e.message) : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text style={[styles.server, { color: t.muted }]}>{server}</Text>
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.step, { color: t.text }]}>1. In OpenInbox on your computer, open Settings → API keys.</Text>
          <Text style={[styles.step, { color: t.text }]}>2. Create a key with Read, Send and Modify, and name it after this phone.</Text>
          <Text style={[styles.step, { color: t.text }]}>3. Paste it here. It is kept in this phone&apos;s secure storage.</Text>
        </View>
        <Field
          label="API key"
          placeholder="oik_…"
          value={key}
          onChangeText={setKey}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Button title="Paste from clipboard" kind="secondary" onPress={async () => setKey((await Clipboard.getStringAsync()).trim())} />
        <ErrorText>{error}</ErrorText>
        <Button title="Connect" onPress={submit} loading={busy} disabled={!key.trim()} />
        <Text style={[styles.note, { color: t.faint }]}>Scanning a QR code from OpenInbox, and signing in through the browser, come once the server supports them.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  server: { fontSize: 14, textAlign: 'center' },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  step: { fontSize: 14, lineHeight: 20 },
  note: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
