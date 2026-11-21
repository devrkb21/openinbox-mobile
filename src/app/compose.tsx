// Writing a new message or a reply.
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import type { Message } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { Disconnected } from '@/components/Disconnected';
import { Button, Centered, ErrorText } from '@/components/ui';
import { isEmail, parseRecipients, quote, randomKey, replySubject } from '@/lib/format';
import { useTheme } from '@/lib/theme';

export default function Compose() {
  const { replyTo, threadId } = useLocalSearchParams<{ replyTo?: string; threadId?: string }>();
  const { api, active, ready, disconnected } = useAccounts();
  const t = useTheme();
  const boxes = useQuery({ queryKey: ['mailboxes', active?.id], queryFn: () => api!.mailboxes(), enabled: !!api });
  const original = useQuery({ queryKey: ['message', active?.id, replyTo], queryFn: () => api!.message(Number(replyTo)), enabled: !!api && !!replyTo });
  if (ready && !api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;
  if (!ready || boxes.isLoading || (replyTo && original.isLoading)) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  const senders = (boxes.data ?? []).filter((b) => b.canSend).flatMap((b) => b.addresses);
  return <ComposeForm senders={senders} draft={draftFor(original.data, senders)} replyTo={replyTo} threadId={threadId} />;
}

interface Draft {
  from: string;
  to: string;
  subject: string;
  body: string;
}

// A reply goes to the sender (or Reply-To), from the address the message was sent to.
function draftFor(m: Message | undefined, senders: string[]): Draft {
  if (!m) return { from: senders[0] ?? '', to: '', subject: '', body: '' };
  const back = m.direction === 'out' ? m.to[0] : (m.replyTo ?? m.from);
  const mine = [...m.to, ...m.cc].map((a) => a.address.toLowerCase()).find((a) => senders.includes(a));
  return {
    from: m.direction === 'out' ? m.from.address : (mine ?? senders[0] ?? ''),
    to: back?.address ?? '',
    subject: replySubject(m.subject),
    body: quote(m.text, m.from, m.sentAt),
  };
}

function ComposeForm({ senders, draft, replyTo, threadId }: { senders: string[]; draft: Draft; replyTo?: string; threadId?: string }) {
  const { api, active } = useAccounts();
  const qc = useQueryClient();
  const t = useTheme();
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // One key per message, so tapping Send again after a lost answer doesn't send twice.
  const key = useRef(randomKey());

  const send = async () => {
    setError('');
    const recipients = parseRecipients(to);
    const copies = parseRecipients(cc);
    const bad = [...recipients, ...copies].find((r) => !isEmail(r.address));
    if (!recipients.length) return setError('Add at least one recipient.');
    if (bad) return setError(`${bad.address} is not an email address.`);
    if (!from) return setError('None of your mailboxes can send.');
    setBusy(true);
    try {
      const r = await api!.send(
        { from, to: recipients, cc: copies.length ? copies : undefined, subject, text: body, inReplyTo: replyTo ? Number(replyTo) : undefined },
        key.current,
      );
      if (r.status === 'failed' && r.error) throw new ApiError(0, 'send_failed', r.error);
      qc.invalidateQueries({ queryKey: ['threads'] });
      if (threadId) qc.invalidateQueries({ queryKey: ['thread', active?.id, Number(threadId)] });
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const input = [styles.input, { color: t.text, borderColor: t.border }];
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.surface }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: replyTo ? 'Reply' : 'New message' }} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={[styles.row, { borderColor: t.border }]}>
          <Text style={[styles.label, { color: t.muted }]}>From</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {senders.map((s) => (
              <Pressable key={s} onPress={() => setFrom(s)} style={[styles.sender, { backgroundColor: s === from ? t.primary : t.surface2 }]} accessibilityRole="radio" accessibilityLabel={`From ${s}`} accessibilityState={{ checked: s === from }}>
                <Text style={{ color: s === from ? t.primaryText : t.text, fontSize: 13 }}>{s}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        <View style={[styles.row, { borderColor: t.border }]}>
          <Text style={[styles.label, { color: t.muted }]}>To</Text>
          <TextInput value={to} onChangeText={setTo} style={input} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="name@example.com" placeholderTextColor={t.faint} accessibilityLabel="To" />
        </View>
        <View style={[styles.row, { borderColor: t.border }]}>
          <Text style={[styles.label, { color: t.muted }]}>Cc</Text>
          <TextInput value={cc} onChangeText={setCc} style={input} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" accessibilityLabel="Cc" />
        </View>
        <View style={[styles.row, { borderColor: t.border }]}>
          <TextInput value={subject} onChangeText={setSubject} style={[input, { fontWeight: '600' }]} placeholder="Subject" placeholderTextColor={t.faint} accessibilityLabel="Subject" />
        </View>
        <TextInput value={body} onChangeText={setBody} style={[styles.body, { color: t.text }]} multiline textAlignVertical="top" placeholder="Message" placeholderTextColor={t.faint} accessibilityLabel="Message" />
        <ErrorText>{error}</ErrorText>
        <Button title="Send" onPress={send} loading={busy} disabled={!to.trim()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 4, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  label: { width: 40, fontSize: 14 },
  input: { flex: 1, fontSize: 15, minHeight: 44 },
  sender: { paddingHorizontal: 10, height: 30, borderRadius: 15, justifyContent: 'center' },
  body: { minHeight: 240, fontSize: 15, lineHeight: 22, paddingVertical: 12 },
});
