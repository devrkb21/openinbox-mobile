// Connecting with an Inbox API key, for an OpenInbox that can't connect phones by code yet, or for
// someone who'd rather create the key themselves.
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { ApiError, checkServer, normalizeServer } from '@/api/client';
import { useAccounts } from '@/accounts/AccountProvider';
import { Button, ErrorText, Field } from '@/components/ui';
import { openMail } from '@/lib/navigation';
import { useTheme } from '@/lib/theme';

export default function Connect() {
  const t = useTheme();
  const params = useLocalSearchParams<{ server?: string }>();
  const { connect } = useAccounts();
  const [server, setServer] = useState(params.server ?? '');
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      const target = normalizeServer(server);
      await checkServer(target);
      await connect(target, key.trim());
      openMail();
    } catch (e) {
      setError(e instanceof ApiError ? (e.status === 401 ? 'The server refused this key. Check that it was copied completely and is not expired.' : e.message) : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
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
        <Button title="Connect" onPress={submit} loading={busy} disabled={!server.trim() || !key.trim()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  step: { fontSize: 14, lineHeight: 20 },
});
