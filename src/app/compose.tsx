// Writing a new message, a reply, a reply to all or a forward.
import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Redirect, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { File as DeviceFile } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { AtSign, Check, ChevronDown, CircleAlert, Clock, FolderOpen, Images, Paperclip, SendHorizontal, TriangleAlert, X } from 'lucide-react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, type InboxApi } from '@/api/client';
import { ATTACHMENT_LIMITS } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { AttachmentChips } from '@/components/AttachmentChips';
import { Disconnected } from '@/components/Disconnected';
import { FIELD_LABEL, FIELD_ROW, RecipientField } from '@/components/RecipientField';
import { Sheet } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { base64Size, bytesToBase64 } from '@/lib/base64';
import {
  commitRecipients,
  composeRequest,
  describeFile,
  draftFor,
  fitAttachments,
  hasChanges,
  recipientList,
  recipientsFrom,
  recipientString,
  TITLES,
  type ComposeMode,
  type Draft,
  type PendingFile,
  type RecipientValue,
} from '@/lib/compose';
import { confirm } from '@/lib/confirm';
import { isEmail, randomKey } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { laterOptions, type Later } from '@/lib/later';
import { useTheme } from '@/lib/theme';
import { AppBar, ErrorState, font, goBack, HIT, Icon, IconButton, motion, radius, Skeleton, space, Tap, Txt, type } from '@/ui';

// An iPhone gets the cursor once the screen knows where it sits (see `settle` below); elsewhere
// the field asks for it as it appears.
const FOCUS_ON_MOUNT = Platform.OS !== 'ios';

// Typed text is the body style one size up: easier to hit and to read back while writing.
const TYPING = { fontFamily: font.regular, fontSize: 16, letterSpacing: type.body.letterSpacing } as const;

export default function Compose() {
  // This screen slides up as a sheet, which on an iPhone starts below the status bar. Its own
  // provider measures the sheet, so the bar isn't padded for a status bar that isn't above it.
  return (
    <SafeAreaProvider>
      <ComposeScreen />
    </SafeAreaProvider>
  );
}

function ComposeScreen() {
  const params = useLocalSearchParams<{ mode?: string; messageId?: string; replyTo?: string; threadId?: string }>();
  const { mode, messageId } = composeRequest(params);
  const { api, active, ready, disconnected } = useAccounts();
  const t = useTheme();
  const boxes = useQuery({ queryKey: ['mailboxes', active?.id], queryFn: () => api!.mailboxes(), enabled: !!api });
  const original = useQuery({ queryKey: ['message', active?.id, messageId], queryFn: () => api!.message(messageId!), enabled: !!api && !!messageId });
  if (ready && !api) return <Redirect href="/welcome" />;
  if (disconnected) return <Disconnected />;
  if (!ready || boxes.isLoading || (messageId && original.isLoading)) return <ComposeSkeleton mode={mode} />;
  // Without the original there is nothing to answer or forward.
  if (messageId && !original.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.surface }}>
        <Stack.Screen options={{ title: TITLES[mode] }} />
        <AppBar back="close" title={TITLES[mode]} />
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <ErrorState message={original.error instanceof ApiError ? original.error.message : "Couldn't load the message."} onRetry={() => void original.refetch()} />
        </View>
      </View>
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
  const insets = useSafeAreaInsets();
  // What the screen opened with, kept as it was: leaving asks first only if something changed.
  // Its recipients are spelled the way the chips spell them, so untouched chips don't count.
  const [start] = useState(() => ({
    ...draft,
    to: recipientString(recipientsFrom(draft.to)),
    cc: recipientString(recipientsFrom(draft.cc)),
    bcc: recipientString(recipientsFrom(draft.bcc)),
  }));
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(() => recipientsFrom(draft.to));
  const [cc, setCc] = useState(() => recipientsFrom(draft.cc));
  const [bcc, setBcc] = useState(() => recipientsFrom(draft.bcc));
  const [copies, setCopies] = useState(false);
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [attachments, setAttachments] = useState(draft.attachments);
  // Why a file isn't attached: over a limit, or not kept on the server.
  const [notice, setNotice] = useState(draft.notice);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'from' | 'attach' | 'later' | null>(null);
  // The times offered, worked out when the sheet opens. Kept after it closes so it slides away full.
  const [times, setTimes] = useState<Later[]>([]);
  // The time picked under Send later. Send then schedules for it.
  const [sendAt, setSendAt] = useState<Later | null>(null);
  const [leaving, setLeaving] = useState(false);
  // One key per message, so tapping Send again after a lost answer doesn't send twice.
  const [key, setKey] = useState(randomKey);
  // A reply or a forward opens with the cursor above the quoted text, not after it.
  const [caret, setCaret] = useState<{ start: number; end: number } | undefined>(draft.body ? { start: 0, end: 0 } : undefined);
  const [scrolled, setScrolled] = useState(false);
  // How far down the screen starts, for the keyboard: a sheet on an iPhone doesn't start at the top.
  const [top, setTop] = useState(0);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const focused = useRef(false);
  const toInput = useRef<ComponentRef<typeof TextInput>>(null);
  const subjectInput = useRef<ComponentRef<typeof TextInput>>(null);
  const bodyInput = useRef<ComponentRef<typeof TextInput>>(null);

  const title = TITLES[start.mode];
  const replying = start.mode === 'reply' || start.mode === 'replyAll';
  const filled = (v: RecipientValue) => v.chips.length > 0 || !!v.text.trim();
  // Cc and Bcc can't be folded away while they hold someone the message would still go to.
  const copiesFilled = filled(cc) || filled(bcc);
  const showCopies = copies || copiesFilled;
  const canSend = filled(to);

  const changed = !leaving && hasChanges(start, { to: recipientString(to), cc: recipientString(cc), bcc: recipientString(bcc), subject, body, attachments });
  const allowLeave = usePreventRemove(changed, ({ repeat }) => {
    void confirm('Discard this message?', "What you've written will be lost.", 'Discard', true).then((ok) => {
      if (!ok) return;
      setLeaving(true);
      repeat();
    });
  });

  // The bar's X asks itself: the web build doesn't report a blocked back to the hook above,
  // which still covers the phone's back button and swipe-back.
  const cancel = async () => {
    if (changed && !(await confirm('Discard this message?', "What you've written will be lost.", 'Discard', true))) return;
    setLeaving(true);
    allowLeave();
    goBack();
  };

  const check = (fields: { to: RecipientValue; cc: RecipientValue; bcc: RecipientValue }) => {
    const recipients = recipientList(fields.to);
    const ccs = recipientList(fields.cc);
    const bccs = recipientList(fields.bcc);
    const bad = [...recipients, ...ccs, ...bccs].find((r) => !isEmail(r.address));
    const problem = !recipients.length ? 'Add at least one recipient.' : bad ? `${bad.address || bad.name || 'One recipient'} is not an email address.` : !from ? 'None of your mailboxes can send.' : '';
    setError(problem);
    return problem ? null : { recipients, ccs, bccs };
  };

  const send = async () => {
    if (busy || !api) return;
    // An address still being typed counts, and becomes a chip so it can be seen and checked.
    const fields = { to: commitRecipients(to), cc: commitRecipients(cc), bcc: commitRecipients(bcc) };
    setTo(fields.to);
    setCc(fields.cc);
    setBcc(fields.bcc);
    const r = check(fields);
    if (!r) return haptics.warning();
    if (sendAt && sendAt.at <= Date.now()) {
      setSendAt(null);
      setError(`${sendAt.detail} has passed. Pick another time, or send now.`);
      return haptics.warning();
    }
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
          sendAt: sendAt?.at,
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
      toast.show(result.status === 'scheduled' && sendAt ? `Scheduled for ${sendAt.detail}` : 'Sent');
      setLeaving(true);
      allowLeave();
      goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      haptics.warning();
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

  // On an iPhone the keyboard is kept clear of the text by how far down the screen starts, so
  // that is measured first and the cursor placed after: the keyboard then rises to the right height.
  const settle = () => {
    if (Platform.OS !== 'ios') return;
    frame.current?.measureInWindow((_x, y) => {
      setTop(y);
      if (focused.current) return;
      focused.current = true;
      setTimeout(() => (replying ? bodyInput : toInput).current?.focus(), 0);
    });
  };

  // The keyboard goes first, or the sheet would come up behind it.
  const open = (which: 'from' | 'attach' | 'later') => {
    Keyboard.dismiss();
    if (which === 'later') setTimes(laterOptions());
    setSheet(which);
  };
  const close = () => setSheet(null);

  const line = <View style={[styles.line, { backgroundColor: t.border }]} />;
  const choosesFrom = senders.length > 1;
  const fromRow = (
    <View style={styles.row}>
      <View style={styles.label}>
        <Txt variant="callout" color={t.muted}>
          From
        </Txt>
      </View>
      <Txt variant="body" color={from ? t.text : t.faint} numberOfLines={1} style={{ flex: 1 }}>
        {from || 'No mailbox can send'}
      </Txt>
      {choosesFrom ? (
        <View style={styles.end}>
          <Icon icon={ChevronDown} size={18} color={t.faint} />
        </View>
      ) : (
        <View style={{ width: space.md }} />
      )}
    </View>
  );

  return (
    <View ref={frame} style={{ flex: 1, backgroundColor: t.surface }} onLayout={settle}>
      <Stack.Screen options={{ title }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={top}>
        <AppBar
          back="close"
          onBack={() => void cancel()}
          title={title}
          border={scrolled}
          right={
            <>
              <IconButton icon={Paperclip} label="Attach files" onPress={() => open('attach')} disabled={busy} />
              <IconButton icon={Clock} label={sendAt ? `Send later, ${sendAt.detail}` : 'Send later'} onPress={() => open('later')} disabled={busy} color={sendAt ? t.primary : undefined} />
              <SendButton label={sendAt ? `Schedule for ${sendAt.detail}` : 'Send'} busy={busy} disabled={!canSend} onPress={() => void send()} />
            </>
          }
        />
        {error ? <Banner tone="danger" text={error} onClose={() => setError('')} /> : null}
        {notice ? <Banner tone="warning" text={notice} onClose={() => setNotice('')} /> : null}
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
          scrollEventThrottle={32}
          onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 2)}
        >
          {choosesFrom ? (
            <Tap accessibilityRole="button" accessibilityLabel={`From ${from}`} accessibilityHint="Chooses the address to send from" onPress={() => open('from')} scale={1} highlight={t.surface2}>
              {fromRow}
            </Tap>
          ) : (
            fromRow
          )}
          {line}
          <RecipientField
            label="To"
            value={to}
            onChange={setTo}
            inputRef={toInput}
            autoFocus={FOCUS_ON_MOUNT && !replying}
            onNext={() => subjectInput.current?.focus()}
            right={copiesFilled ? null : <CopiesToggle open={showCopies} onPress={() => setCopies((on) => !on)} />}
          />
          {line}
          {showCopies ? (
            <Animated.View entering={FadeIn.duration(motion.fast)}>
              <RecipientField label="Cc" value={cc} onChange={setCc} onNext={() => subjectInput.current?.focus()} />
              {line}
              <RecipientField label="Bcc" value={bcc} onChange={setBcc} onNext={() => subjectInput.current?.focus()} />
              {line}
            </Animated.View>
          ) : null}
          <TextInput
            ref={subjectInput}
            value={subject}
            onChangeText={setSubject}
            placeholder="Subject"
            placeholderTextColor={t.faint}
            selectionColor={t.primary}
            cursorColor={t.primary}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => bodyInput.current?.focus()}
            accessibilityLabel="Subject"
            style={[styles.subject, TYPING, { color: t.text, fontFamily: subject ? font.semibold : font.regular }]}
          />
          {line}
          <AttachmentChips files={attachments} onRemove={remove} disabled={busy} />
          {sendAt ? (
            <Animated.View entering={FadeIn.duration(motion.fast)} exiting={FadeOut.duration(motion.fast)} style={[styles.scheduled, { backgroundColor: t.primarySoft }]}>
              <Tap accessibilityRole="button" accessibilityLabel={`Sends ${sendAt.detail}`} accessibilityHint="Chooses another time" onPress={() => open('later')} disabled={busy} scale={0.98} style={styles.scheduledText}>
                <Icon icon={Clock} size={16} color={t.primarySoftText} />
                <Txt variant="callout" weight="medium" color={t.primarySoftText} numberOfLines={1} style={{ flexShrink: 1 }}>
                  Sends {sendAt.detail}
                </Txt>
              </Tap>
              <Tap accessibilityRole="button" accessibilityLabel="Send now instead" onPress={() => setSendAt(null)} disabled={busy} hitSlop={6} scale={0.88} style={styles.small}>
                <Icon icon={X} size={16} color={t.primarySoftText} strokeWidth={2} />
              </Tap>
            </Animated.View>
          ) : null}
          <TextInput
            ref={bodyInput}
            value={body}
            onChangeText={(text) => {
              setBody(text);
              setCaret(undefined);
            }}
            // Once the cursor has been put above the quote, it is the writer's to move.
            selection={caret}
            onSelectionChange={() => setCaret(undefined)}
            autoFocus={FOCUS_ON_MOUNT && replying}
            multiline
            // The page scrolls, not the text inside its box, so the message grows with what's written.
            scrollEnabled={false}
            textAlignVertical="top"
            placeholder="Write your message"
            placeholderTextColor={t.faint}
            selectionColor={t.primary}
            cursorColor={t.primary}
            accessibilityLabel="Message"
            style={[styles.body, TYPING, { color: t.text, paddingBottom: insets.bottom + space.xxl }]}
          />
        </ScrollView>
      </KeyboardAvoidingView>
      <Sheet
        visible={sheet === 'from'}
        onClose={close}
        title="Send from"
        options={senders.map((s) => ({
          label: s,
          icon: s === from ? Check : AtSign,
          onPress: () => {
            haptics.select();
            setFrom(s);
          },
        }))}
      />
      <Sheet
        visible={sheet === 'attach'}
        onClose={close}
        title="Attach"
        options={[
          { label: 'Photos', detail: 'Photos and videos from your library', icon: Images, onPress: () => afterSheet(pickPhotos) },
          { label: 'Files', detail: 'Documents and anything else on this phone', icon: FolderOpen, onPress: () => afterSheet(pickFiles) },
        ]}
      />
      <Sheet
        visible={sheet === 'later'}
        onClose={close}
        title="Send later"
        options={times.map((o) => ({
          label: o.label,
          detail: o.detail,
          icon: Clock,
          onPress: () => {
            haptics.select();
            setSendAt(o);
          },
        }))}
      />
    </View>
  );
}

// The one filled button of the screen. It shows a spinner while the message goes out.
function SendButton({ label, busy, disabled, onPress }: { label: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      onPress={() => {
        if (busy) return;
        haptics.tap();
        onPress();
      }}
      disabled={disabled}
      hitSlop={4}
      scale={busy ? 1 : 0.92}
      style={[styles.send, { backgroundColor: t.primary }]}
    >
      {busy ? <ActivityIndicator size="small" color={t.primaryText} /> : <Icon icon={SendHorizontal} size={19} color={t.primaryText} strokeWidth={2} />}
    </Tap>
  );
}

// The arrow at the end of To that shows Cc and Bcc. It turns over while they're open.
function CopiesToggle({ open, onPress }: { open: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Tap accessibilityRole="button" accessibilityLabel={open ? 'Hide Cc and Bcc' : 'Show Cc and Bcc'} accessibilityState={{ expanded: open }} onPress={onPress} scale={0.88} style={styles.end}>
      <Animated.View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }], transitionProperty: 'transform', transitionDuration: motion.fast, transitionTimingFunction: 'ease-out' }}>
        <Icon icon={ChevronDown} size={20} color={t.muted} />
      </Animated.View>
    </Tap>
  );
}

// A slim row under the bar: red for what stopped the message, amber for a file left out.
function Banner({ tone, text, onClose }: { tone: 'danger' | 'warning'; text: string; onClose: () => void }) {
  const t = useTheme();
  const color = tone === 'danger' ? t.danger : t.warning;
  return (
    <Animated.View
      entering={FadeIn.duration(motion.fast)}
      exiting={FadeOut.duration(motion.fast)}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: tone === 'danger' ? t.dangerSoft : t.warningSoft }]}
    >
      <View style={styles.bannerIcon}>
        <Icon icon={tone === 'danger' ? CircleAlert : TriangleAlert} size={17} color={color} />
      </View>
      <Txt variant="callout" style={styles.bannerText}>
        {text}
      </Txt>
      <Tap accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onClose} hitSlop={6} scale={0.88} style={styles.small}>
        <Icon icon={X} size={16} color={color} strokeWidth={2} />
      </Tap>
    </Animated.View>
  );
}

// The shape of the form while the message being answered or forwarded loads.
function ComposeSkeleton({ mode }: { mode: ComposeMode }) {
  const t = useTheme();
  const line = <View style={[styles.line, { backgroundColor: t.border }]} />;
  return (
    <View style={{ flex: 1, backgroundColor: t.surface }} accessibilityLabel="Loading">
      <Stack.Screen options={{ title: TITLES[mode] }} />
      <AppBar back="close" title={TITLES[mode]} />
      <View style={styles.page}>
        {(['46%', '58%'] as const).map((width) => (
          <View key={width}>
            <View style={styles.row}>
              <View style={styles.label}>
                <Skeleton width={30} />
              </View>
              <Skeleton width={width} height={14} />
            </View>
            {line}
          </View>
        ))}
        <View style={styles.row}>
          <Skeleton width="64%" height={16} />
        </View>
        {line}
        <View style={{ padding: space.lg, gap: space.md }}>
          <Skeleton width="92%" />
          <Skeleton width="78%" />
          <Skeleton width="86%" />
          <Skeleton width="40%" />
        </View>
      </View>
    </View>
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
  // At least as tall as the screen, so the message's box reaches the bottom and a tap anywhere
  // under the fields starts writing.
  page: { flexGrow: 1, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: FIELD_ROW, paddingLeft: space.lg, paddingRight: space.xs },
  label: { width: FIELD_LABEL },
  // Hairlines start at the text, as in the lists of mail.
  line: { height: StyleSheet.hairlineWidth, marginLeft: space.lg },
  end: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  subject: { minHeight: FIELD_ROW, paddingHorizontal: space.lg, paddingVertical: 0 },
  body: { flexGrow: 1, minHeight: 220, paddingHorizontal: space.lg, paddingTop: space.lg, lineHeight: 24 },
  send: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginLeft: space.xs, marginRight: space.sm },
  scheduled: { flexDirection: 'row', alignItems: 'center', minHeight: 40, marginHorizontal: space.lg, marginTop: space.md, paddingLeft: space.md, paddingRight: space.xs, borderRadius: radius.md },
  scheduledText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 },
  small: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingLeft: space.lg, paddingRight: space.sm, paddingVertical: space.xs },
  // Lined up with the first line of the text beside it.
  bannerIcon: { height: 32, justifyContent: 'center' },
  bannerText: { flex: 1, paddingVertical: 6 },
});
