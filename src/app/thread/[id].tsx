// One conversation: its messages, and what can be done with it.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import type { Message, ThreadAction } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { Disconnected } from '@/components/Disconnected';
import { MailBody } from '@/components/MailBody';
import { Centered, ErrorText } from '@/components/ui';
import { addressLabel, fullDate } from '@/lib/format';
import { hasRemoteImages } from '@/lib/html';
import { useTheme } from '@/lib/theme';

export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = Number(id);
  const { api, active, ready, disconnected } = useAccounts();
  const qc = useQueryClient();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: ['thread', active?.id, threadId], queryFn: () => api!.thread(threadId), enabled: !!api });

  const act = useMutation({
    mutationFn: (action: ThreadAction) => api!.act([threadId], action),
    onSuccess: (_r, action) => {
      qc.invalidateQueries({ queryKey: ['threads'] });
      qc.invalidateQueries({ queryKey: ['thread', active?.id, threadId] });
      if (action === 'archive' || action === 'trash' || action === 'spam' || action === 'unread') router.back();
    },
  });

  // Opening an unread conversation marks it read, as in the web app.
  const unread = q.data?.thread.unreadCount ?? 0;
  useEffect(() => {
    if (unread > 0 && api) {
      api
        .act([threadId], 'read')
        .then(() => qc.invalidateQueries({ queryKey: ['threads'] }))
        .catch(() => undefined);
    }
  }, [unread, api, threadId, qc]);

  if (ready && !api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;
  if (!ready || q.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (q.error || !q.data) {
    return (
      <Centered>
        <ErrorText>{q.error instanceof ApiError ? q.error.message : 'This conversation could not be loaded.'}</ErrorText>
      </Centered>
    );
  }

  const { thread, messages } = q.data;
  const last = messages[messages.length - 1];
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: '' }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 90 + insets.bottom }}>
        <Text style={[styles.subject, { color: t.text }]}>{thread.subject || '(no subject)'}</Text>
        {messages.map((m, i) => (
          <MessageCard key={m.id} message={m} expanded={i === messages.length - 1 || !m.isRead} />
        ))}
        {act.error ? (
          <View style={{ padding: 16 }}>
            <ErrorText>{act.error instanceof ApiError ? act.error.message : String(act.error)}</ErrorText>
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.bar, { backgroundColor: t.surface, borderColor: t.border, paddingBottom: 10 + insets.bottom }]}>
        <BarButton label="Reply" onPress={() => last && router.push({ pathname: '/compose', params: { replyTo: String(last.id), threadId: String(threadId) } })} />
        <BarButton label={thread.starred ? 'Unstar' : 'Star'} onPress={() => act.mutate(thread.starred ? 'unstar' : 'star')} />
        <BarButton label={thread.folder === 'archive' ? 'To inbox' : 'Archive'} onPress={() => act.mutate(thread.folder === 'archive' ? 'inbox' : 'archive')} />
        <BarButton label="Unread" onPress={() => act.mutate('unread')} />
        <BarButton label="Delete" danger onPress={() => act.mutate('trash')} />
      </View>
    </View>
  );
}

function MessageCard({ message: m, expanded: startOpen }: { message: Message; expanded: boolean }) {
  const t = useTheme();
  const [open, setOpen] = useState(startOpen);
  const [images, setImages] = useState(false);
  const remote = hasRemoteImages(m.html);
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`Message from ${addressLabel(m.from)}`} accessibilityState={{ expanded: open }}>
        <View style={styles.head}>
          <Text style={[styles.from, { color: t.text }]} numberOfLines={1}>
            {addressLabel(m.from)}
          </Text>
          <Text style={[styles.date, { color: t.muted }]}>{fullDate(m.sentAt)}</Text>
        </View>
        {open ? (
          <Text style={[styles.to, { color: t.muted }]} numberOfLines={2}>
            to {[...m.to, ...m.cc].map(addressLabel).join(', ') || '(nobody)'}
          </Text>
        ) : (
          <Text style={[styles.to, { color: t.muted }]} numberOfLines={1}>
            {m.snippet}
          </Text>
        )}
      </Pressable>
      {open && (
        <View style={{ marginTop: 10 }}>
          {remote && !images && (
            <Pressable onPress={() => setImages(true)} style={[styles.images, { backgroundColor: t.surface2 }]} accessibilityRole="button">
              <Text style={{ color: t.muted, fontSize: 13 }}>Images are hidden to protect your privacy. </Text>
              <Text style={{ color: t.primary, fontSize: 13, fontWeight: '600' }}>Show images</Text>
            </Pressable>
          )}
          <MailBody html={m.html} text={m.text} remoteImages={images} dark={t.dark} />
          {m.attachments.filter((a) => !a.inline).length > 0 && (
            <Text style={{ color: t.muted, fontSize: 13, marginTop: 8 }}>
              📎{' '}
              {m.attachments
                .filter((a) => !a.inline)
                .map((a) => a.filename || 'attachment')
                .join(', ')}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

function BarButton({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.barButton, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: danger ? t.danger : t.primary, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  subject: { fontSize: 20, fontWeight: '700', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  card: { marginHorizontal: 12, marginTop: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  from: { flex: 1, fontSize: 15, fontWeight: '600' },
  date: { fontSize: 12 },
  to: { fontSize: 13, marginTop: 2 },
  images: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, borderRadius: 8, marginBottom: 8 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-around', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  barButton: { paddingHorizontal: 8, paddingVertical: 6 },
});
