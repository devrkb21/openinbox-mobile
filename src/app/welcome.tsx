// First screen: which OpenInbox server to connect to.
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, checkServer, normalizeServer } from '@/api/client';
import { Button, ErrorText, Field } from '@/components/ui';
import { useTheme } from '@/lib/theme';

export default function Welcome() {
  const t = useTheme();
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const next = async () => {
    setError('');
    setBusy(true);
    try {
      const server = normalizeServer(address);
      await checkServer(server);
      router.push({ pathname: '/connect', params: { server } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={[styles.logo, { backgroundColor: t.primary }]}>
            <Text style={styles.logoText}>OI</Text>
          </View>
          <Text style={[styles.title, { color: t.text }]}>OpenInbox</Text>
          <Text style={[styles.lead, { color: t.muted }]}>Your own email, on your own domains. Connect to your OpenInbox server to read and send mail from this phone.</Text>
          <Field
            label="Server address"
            placeholder="mail.example.com"
            value={address}
            onChangeText={setAddress}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={next}
            hint="The address you open OpenInbox at in your browser."
          />
          <ErrorText>{error}</ErrorText>
          <Button title="Continue" onPress={next} loading={busy} disabled={!address.trim()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 16, flexGrow: 1, justifyContent: 'center', maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  logoText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  title: { fontSize: 26, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginBottom: 8 },
});
