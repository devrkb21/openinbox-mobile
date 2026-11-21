// The files attached to a message. Tapping one downloads it: on a phone into the app's cache and
// then to the share sheet, to open or save it with another app; in the web build, as a browser
// download. Files the server didn't keep are shown, greyed out, so the reader knows they existed.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { InboxApi } from '@/api/client';
import type { Attachment } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { downloadErrorText, fileKind, safeFilename, shareMimeType } from '@/lib/attachments';
import { fileSize } from '@/lib/base64';
import { useTheme } from '@/lib/theme';

export function Attachments({ attachments }: { attachments: Attachment[] }) {
  if (!attachments.length) return null;
  return (
    <View style={styles.list}>
      {attachments.map((a) => (
        <AttachmentRow key={a.id} attachment={a} />
      ))}
    </View>
  );
}

function AttachmentRow({ attachment: a }: { attachment: Attachment }) {
  const t = useTheme();
  const { api } = useAccounts();
  const [busy, setBusy] = useState(false);
  // 0 to 1 while a phone download knows its size.
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Leaving the conversation stops a download still running, so no share sheet opens elsewhere.
  const running = useRef(new Set<AbortController>());
  useEffect(() => {
    const downloads = running.current;
    return () => downloads.forEach((c) => c.abort());
  }, []);

  const name = a.filename || 'attachment';
  const kept = a.stored;

  const open = async () => {
    if (!api || !kept || busy) return;
    setBusy(true);
    setError(null);
    setProgress(null);
    const controller = new AbortController();
    running.current.add(controller);
    try {
      if (Platform.OS === 'web') await downloadInBrowser(api, a);
      else await openOnPhone(api, a, controller.signal, setProgress);
    } catch (e) {
      if (!controller.signal.aborted) setError(downloadErrorText(e));
    } finally {
      running.current.delete(controller);
      setBusy(false);
    }
  };

  const detail = !kept ? 'Not kept on the server' : busy ? `Downloading…${progress !== null ? ` ${Math.round(progress * 100)}%` : ''}` : fileSize(a.size);
  return (
    <Pressable
      onPress={() => void open()}
      disabled={!kept}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${kept ? fileSize(a.size) : 'not kept on the server'}`}
      accessibilityHint={kept ? (Platform.OS === 'web' ? 'Downloads the file' : 'Downloads the file to open or save it') : undefined}
      accessibilityState={{ disabled: !kept, busy }}
      style={({ pressed }) => [styles.row, { borderColor: t.border, backgroundColor: pressed && kept ? t.surface2 : t.surface, opacity: kept ? 1 : 0.5 }]}
    >
      <View style={[styles.badge, { backgroundColor: t.surface2 }]}>
        <Text style={[styles.kind, { color: t.muted }]} numberOfLines={1}>
          {fileKind(name, a.contentType)}
        </Text>
      </View>
      <View style={styles.text}>
        <Text style={[styles.name, { color: t.text }]} numberOfLines={1} ellipsizeMode="middle">
          {name}
        </Text>
        <Text style={[styles.detail, { color: error ? t.danger : t.muted }]} numberOfLines={2} accessibilityLiveRegion="polite">
          {error ?? detail}
        </Text>
      </View>
      {busy && <ActivityIndicator color={t.primary} />}
    </Pressable>
  );
}

async function openOnPhone(api: InboxApi, a: Attachment, signal: AbortSignal, onProgress: (p: number | null) => void) {
  const { url, headers } = api.attachmentRequest(a.id);
  // A folder for each attachment, so files with the same name don't overwrite each other.
  const folder = new Directory(Paths.cache, 'attachments', String(a.id));
  folder.create({ intermediates: true, idempotent: true });
  const file = await File.downloadFileAsync(url, new File(folder, safeFilename(a.filename)), {
    headers,
    idempotent: true,
    signal,
    onProgress: ({ bytesWritten, totalBytes }) => {
      // The server may leave out the length; the size it listed is close enough then.
      const total = totalBytes > 0 ? totalBytes : a.size;
      onProgress(total > 0 ? Math.min(1, bytesWritten / total) : null);
    },
  });
  if (signal.aborted) return;
  // Open it in a viewer (Quick Look on iOS, an app that views this type on Android); the share
  // sheet, from which it can be saved or sent on, when nothing on the phone can show it.
  const mimeType = a.contentType || undefined;
  if (await file.canPreview({ mimeType }).catch(() => false)) {
    await file.preview({ mimeType, title: a.filename || undefined });
    return;
  }
  await Sharing.shareAsync(file.uri, { mimeType: shareMimeType(a.filename, a.contentType, Platform.OS), dialogTitle: a.filename || undefined });
}

async function downloadInBrowser(api: InboxApi, a: Attachment) {
  const bytes = await api.attachmentBytes(a.id);
  const href = URL.createObjectURL(new Blob([bytes], { type: a.contentType || 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = a.filename || 'attachment';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked a while later: some browsers only start reading the file after click() returns.
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

const styles = StyleSheet.create({
  list: { marginTop: 10, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  badge: { width: 42, height: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  kind: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 14, fontWeight: '500' },
  detail: { fontSize: 12 },
});
