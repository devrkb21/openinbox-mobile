// Writing a new message, a reply, a reply to all or a forward.
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { File as DeviceFile } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ApiError, type InboxApi } from '@/api/client';
import { ATTACHMENT_LIMITS } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { AttachmentChips } from '@/components/AttachmentChips';
import { Disconnected } from '@/components/Disconnected';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { Button, Centered, ErrorText } from '@/components/ui';
import { base64Size, bytesToBase64 } from '@/lib/base64';
import { composeRequest, describeFile, draftFor, fitAttachments, hasChanges, TITLES, type Draft, type PendingFile } from '@/lib/compose';
import { confirm } from '@/lib/confirm';
import { isEmail, parseRecipients, randomKey } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { laterOptions, type Later } from '@/lib/later';
import { useTheme } from '@/lib/theme';

export default function Compose() {
  const params = useLocalSearchParams<{ mode?: string; messageId?: string; replyTo?: string; threadId?: string }>();
  const { mode, messageId } = composeRequest(params);
  const { api, active, ready, disconnected } = useAccounts();
  const t = useTheme();
  const boxes = useQuery({ queryKey: ['mailboxes', active?.id], queryFn: () => api!.mailboxes(), enabled: !!api });
  const original = useQuery({ queryKey: ['message', active?.id, messageId], queryFn: () => api!.message(messageId!), enabled: !!api && !!messageId });
  if (ready && !api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;
  const title = <Stack.Screen options={{ title: TITLES[mode] }} />;
  if (!ready || boxes.isLoading || (messageId && original.isLoading)) {
    return (
      <Centered>
        {title}
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  // Without the original there is nothing to answer or forward.
  if (messageId && !original.data) {
    return (
      <Centered>
        {title}
        <ErrorText>{original.error instanceof ApiError ? original.error.message : "Couldn't load the message."}</ErrorText>
        <Button title="Try again" kind="secondary" onPress={() => original.refetch()} />
      </Centered>
    );
  }
  const senders = (boxes.data ?? []).filter((b) => b.canSend).flatMap((b) => b.addresses);
  return <ComposeForm key={`${active?.id}-${mode}-${messageId ?? ''}`} senders={senders} draft={draftFor(mode, original.data, senders)} threadId={params.threadId} />;
}

function ComposeForm({ senders, draft, threadId }: { senders: string[]; draft: Draft; threadId?: string }) {
  const { api, active } = useAccounts();
  const qc = useQueryClient();
  const toast = useToast();
  const t = useTheme();
  // What the screen opened with, kept as it was: leaving asks first only if something changed.
  const [start] = useState(draft);
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [cc, setCc] = useState(draft.cc);
  const [bcc, setBcc] = useState(draft.bcc);
  const [copies, setCopies] = useState(!!(draft.cc || draft.bcc));
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [attachments, setAttachments] = useState(draft.attachments);
  // Why a file isn't attached: over a limit, or not kept on the server.
  const [notice, setNotice] = useState(draft.notice);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [later, setLater] = useState<Later[] | null>(null);
  const [leaving, setLeaving] = useState(false);
  // One key per message, so tapping Send again after a lost answer doesn't send twice.
  const [key, setKey] = useState(randomKey);

  const changed = !leaving && hasChanges(start, { to, cc, bcc, subject, body, attachments });
  const allowLeave = usePreventRemove(changed, ({ repeat }) => {
    void confirm('Discard this message?', "What you've written will be lost.", 'Discard', true).then((ok) => {
      if (!ok) return;
      setLeaving(true);
      repeat();
    });
  });

  // The header's Cancel asks itself: the web build doesn't report a blocked back to the hook above,
  // which still covers the phone's back button and swipe-back.
  const cancel = async () => {
    if (changed && !(await confirm('Discard this message?', "What you've written will be lost.", 'Discard', true))) return;
    setLeaving(true);
    allowLeave();
    if (router.canGoBack()) router.back();
    else router.replace('/inbox');
  };

  const check = () => {
    setError('');
    const recipients = parseRecipients(to);
    const ccs = parseRecipients(cc);
    const bccs = parseRecipients(bcc);
    const bad = [...recipients, ...ccs, ...bccs].find((r) => !isEmail(r.address));
    if (!recipients.length) setError('Add at least one recipient.');
    else if (bad) setError(`${bad.address} is not an email address.`);
    else if (!from) setError('None of your mailboxes can send.');
    else return { recipients, ccs, bccs };
    return null;
  };

  const send = async (at?: Later) => {
    const r = check();
    if (!r || !api) return;
    setBusy(true);
    try {
      const contents = await Promise.all(attachments.map((f) => readFile(api, f)));
      // A picker's size can be missing or off; check the real sizes before uploading them.
      const { problem } = fitAttachments([], attachments.map((f, i) => ({ ...f, size: base64Size(contents[i]) })));
      if (problem) throw new ApiError(0, 'too_large', problem);
      const result = await api.send(
        {
          from,
          to: r.recipients,
          cc: r.ccs.length ? r.ccs : undefined,
          bcc: r.bccs.length ? r.bccs : undefined,
          subject,
          text: body,
          inReplyTo: start.inReplyTo,
          sendAt: at?.at,
          attachments: contents.length ? attachments.map((f, i) => ({ filename: f.filename, contentType: f.contentType, content: contents[i] })) : undefined,
        },
        key,
      );
      if (result.status === 'failed' && result.error) {
        // The server keeps a failure under this key. One it won't retry needs a new key, or
        // sending the corrected message would only bring the same failure back.
        if (!result.retryAt) setKey(randomKey());
        throw new ApiError(0, 'send_failed', result.error);
      }
      qc.invalidateQueries({ queryKey: ['threads'] });
      if (threadId) qc.invalidateQueries({ queryKey: ['thread', active?.id, Number(threadId)] });
      haptics.success();
      toast.show(result.status === 'scheduled' && at ? `Scheduled for ${at.detail}` : 'Sent');
      setLeaving(true);
      allowLeave();
      if (router.canGoBack()) router.back();
      else router.replace('/inbox');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const add = (picked: PendingFile[]) => {
    if (!picked.length) return;
    const r = fitAttachments(attachments, picked);
    setAttachments(r.files);
    setNotice(r.problem);
  };
  const room = ATTACHMENT_LIMITS.count - attachments.length;
  const full = () => setNotice(`A message can have ${ATTACHMENT_LIMITS.count} attachments at most.`);

  const pickPhotos = async () => {
    if (room <= 0) return full();
    try {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: room,
        // A JPEG rather than HEIC, which many of the people you write to can't open.
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (!r.canceled) add(r.assets.map((a) => pendingFile({ name: a.fileName ?? a.file?.name, uri: a.uri, mimeType: a.mimeType, size: a.fileSize, file: a.file })));
    } catch (e) {
      setError(`Couldn't open your photos: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const pickFiles = async () => {
    if (room <= 0) return full();
    try {
      const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, base64: false });
      if (!r.canceled) add(r.assets.map((a) => pendingFile({ name: a.name, uri: a.uri, mimeType: a.mimeType, size: a.size, file: a.file })));
    } catch (e) {
      setError(`Couldn't open your files: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const remove = (fileKey: string) => {
    setAttachments((list) => list.filter((f) => f.key !== fileKey));
    setNotice('');
  };

  const input = [styles.input, { color: t.text, borderColor: t.border }];
  const recipientInput = { style: input, autoCapitalize: 'none', autoCorrect: false, keyboardType: 'email-address', placeholderTextColor: t.faint } as const;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.surface }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: TITLES[start.mode],
          headerLeft: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={() => void cancel()} hitSlop={10} style={{ paddingRight: 12 }}>
              <Text style={{ color: t.primary, fontSize: 16 }}>Cancel</Text>
            </Pressable>
          ),
        }}
      />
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
          <TextInput {...recipientInput} value={to} onChangeText={setTo} placeholder="name@example.com" accessibilityLabel="To" />
          {!copies && (
            <Pressable onPress={() => setCopies(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Add Cc or Bcc">
              <Text style={{ color: t.primary, fontSize: 14, fontWeight: '500' }}>Cc/Bcc</Text>
            </Pressable>
          )}
        </View>
        {copies && (
          <>
            <View style={[styles.row, { borderColor: t.border }]}>
              <Text style={[styles.label, { color: t.muted }]}>Cc</Text>
              <TextInput {...recipientInput} value={cc} onChangeText={setCc} accessibilityLabel="Cc" />
            </View>
            <View style={[styles.row, { borderColor: t.border }]}>
              <Text style={[styles.label, { color: t.muted }]}>Bcc</Text>
              <TextInput {...recipientInput} value={bcc} onChangeText={setBcc} accessibilityLabel="Bcc" />
            </View>
          </>
        )}
        <View style={[styles.row, { borderColor: t.border }]}>
          <TextInput value={subject} onChangeText={setSubject} style={[input, { fontWeight: '600' }]} placeholder="Subject" placeholderTextColor={t.faint} accessibilityLabel="Subject" />
          <Pressable onPress={() => setAttaching(true)} disabled={busy} hitSlop={8} accessibilityRole="button" accessibilityLabel="Attach files">
            <Text style={{ color: t.primary, fontSize: 14, fontWeight: '500', opacity: busy ? 0.5 : 1 }}>Attach</Text>
          </Pressable>
        </View>
        <AttachmentChips files={attachments} onRemove={remove} disabled={busy} />
        <ErrorText>{notice}</ErrorText>
        <TextInput value={body} onChangeText={setBody} style={[styles.body, { color: t.text }]} multiline textAlignVertical="top" placeholder="Message" placeholderTextColor={t.faint} accessibilityLabel="Message" />
        <ErrorText>{error}</ErrorText>
        <View style={styles.actions}>
          <Button
            title="Send later"
            kind="secondary"
            onPress={() => {
              if (check()) setLater(laterOptions());
            }}
            disabled={busy || !to.trim()}
          />
          <Button title="Send" onPress={() => void send()} loading={busy} disabled={!to.trim()} style={{ flex: 1 }} />
        </View>
      </ScrollView>
      <Sheet
        visible={attaching}
        onClose={() => setAttaching(false)}
        title="Attach"
        options={[
          { label: 'Photos', detail: 'Photos and videos from your library', onPress: () => afterSheet(pickPhotos) },
          { label: 'Files', onPress: () => afterSheet(pickFiles) },
        ]}
      />
      <Sheet visible={!!later} onClose={() => setLater(null)} title="Send later" options={(later ?? []).map((o) => ({ label: o.label, detail: o.detail, onPress: () => void send(o) }))} />
    </KeyboardAvoidingView>
  );
}

// iOS won't show a picker while the sheet that asked for it is still sliding away.
function afterSheet(open: () => void) {
  if (Platform.OS === 'ios') setTimeout(open, 400);
  else open();
}

// A picked photo or file. On the web its bytes are in a browser File; on a phone, in the copy the
// picker made in the app's cache.
function pendingFile(p: { name?: string | null; uri: string; mimeType?: string | null; size?: number; file?: Blob }): PendingFile {
  const { filename, contentType } = describeFile(p);
  const size = p.size ?? p.file?.size ?? localSize(p.uri);
  return { key: randomKey(), filename, contentType, size, source: p.file ? { kind: 'blob', blob: p.file } : { kind: 'uri', uri: p.uri } };
}

function localSize(uri: string): number {
  try {
    return new DeviceFile(uri).size ?? 0;
  } catch {
    // Unknown here; the size is checked again when sending.
    return 0;
  }
}

// A file's bytes as base64, for the API.
async function readFile(api: InboxApi, f: PendingFile): Promise<string> {
  try {
    if (f.source.kind === 'attachment') return bytesToBase64(await api.attachmentBytes(f.source.id));
    if (f.source.kind === 'blob') return bytesToBase64(await f.source.blob.arrayBuffer());
    return await new DeviceFile(f.source.uri).base64();
  } catch (e) {
    throw new Error(`Couldn't ${f.source.kind === 'attachment' ? 'download' : 'read'} ${f.filename}${e instanceof ApiError ? `: ${e.message}` : '.'}`);
  }
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 4, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  label: { width: 40, fontSize: 14 },
  input: { flex: 1, fontSize: 15, minHeight: 44 },
  sender: { paddingHorizontal: 10, height: 30, borderRadius: 15, justifyContent: 'center' },
  body: { minHeight: 240, fontSize: 15, lineHeight: 22, paddingVertical: 12 },
  actions: { flexDirection: 'row', gap: 10 },
});
