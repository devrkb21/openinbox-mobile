// The files attached to a message, as cards: a tile colored by the kind of file, its name and
// size. Tapping one downloads it: on a phone into the app's cache and then to a viewer, to read or
// save it; in the web build, as a browser download. Files the server didn't keep are shown,
// greyed out, so the reader knows they existed.
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { File as FileIcon, FileArchive, FileImage, FileMusic, FilePlay, FileSpreadsheet, FileText, FileType, Presentation } from 'lucide-react-native';
import type { InboxApi } from '@/api/client';
import type { Attachment } from '@/api/types';
import { useAccounts } from '@/accounts/AccountProvider';
import { downloadErrorText, fileCategory, fileKind, safeFilename, shareMimeType, splitFilename, type FileCategory } from '@/lib/attachments';
import { fileSize } from '@/lib/base64';
import { useTheme, type Theme } from '@/lib/theme';
import { Icon, radius, space, Tap, Txt, type LucideIcon } from '@/ui';

const ICONS: Record<FileCategory, LucideIcon> = {
  pdf: FileText,
  image: FileImage,
  sheet: FileSpreadsheet,
  doc: FileType,
  slides: Presentation,
  archive: FileArchive,
  audio: FileMusic,
  video: FilePlay,
  other: FileIcon,
};

// The theme has red, green and amber but no violet or blue, so the tiles for images and
// documents bring their own pair for light and dark.
const VIOLET = { light: { bg: '#f1ebff', fg: '#7c3aed' }, dark: { bg: '#2a1f4a', fg: '#b9a2ff' } };
const BLUE = { light: { bg: '#e7f0fe', fg: '#2563eb' }, dark: { bg: '#172a4d', fg: '#8ab4ff' } };

function tileColors(t: Theme, category: FileCategory): { bg: string; fg: string } {
  const mode = t.dark ? 'dark' : 'light';
  switch (category) {
    case 'pdf':
      return { bg: t.dangerSoft, fg: t.danger };
    case 'image':
      return VIOLET[mode];
    case 'sheet':
      return { bg: t.successSoft, fg: t.success };
    case 'doc':
      return BLUE[mode];
    case 'archive':
      return { bg: t.warningSoft, fg: t.warning };
    default:
      return { bg: t.surface2, fg: t.muted };
  }
}

// One card fills the message's width on a phone; they sit side by side where there's room.
const CARD_MIN_WIDTH = 232;
const TILE = 40;

export function Attachments({ attachments }: { attachments: Attachment[] }) {
  const t = useTheme();
  if (!attachments.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      {attachments.length > 1 ? (
        <Txt variant="overline" color={t.faint}>
          {attachments.length} attachments
        </Txt>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {attachments.map((a) => (
          <AttachmentCard key={a.id} attachment={a} />
        ))}
      </View>
    </View>
  );
}

function AttachmentCard({ attachment: a }: { attachment: Attachment }) {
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
  const category = fileCategory(name, a.contentType);
  const tile = kept ? tileColors(t, category) : { bg: t.surface2, fg: t.faint };
  const [head, tail] = splitFilename(name);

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

  const size = `${fileKind(name, a.contentType)} · ${fileSize(a.size)}`;
  const detail = !kept ? 'Not kept on the server' : busy ? `Downloading…${progress !== null ? ` ${Math.round(progress * 100)}%` : ''}` : size;
  return (
    <Tap
      onPress={() => void open()}
      disabled={!kept}
      scale={0.98}
      highlight={t.surface2}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${kept ? fileSize(a.size) : 'not kept on the server'}`}
      accessibilityHint={kept ? (Platform.OS === 'web' ? 'Downloads the file' : 'Downloads the file to open or save it') : undefined}
      accessibilityState={{ disabled: !kept, busy }}
      style={{ flexGrow: 1, flexBasis: CARD_MIN_WIDTH, minWidth: 0, maxWidth: '100%', borderRadius: radius.md, borderWidth: 1, borderColor: error ? t.danger : t.borderStrong, overflow: 'hidden' }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm + 2 }}>
        <View style={{ width: TILE, height: TILE, borderRadius: radius.sm, backgroundColor: tile.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon icon={ICONS[category]} size={20} color={tile.fg} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          {/* Two pieces, the first one shrinking: a long name is cut in the middle and keeps its ending. */}
          <View style={{ flexDirection: 'row' }}>
            <Txt variant="callout" weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
              {head}
            </Txt>
            {tail ? (
              <Txt variant="callout" weight="medium" numberOfLines={1} style={{ flexShrink: 0 }}>
                {tail}
              </Txt>
            ) : null}
          </View>
          <Txt variant="caption" color={error ? t.danger : t.muted} numberOfLines={2} accessibilityLiveRegion="polite">
            {error ?? detail}
          </Txt>
        </View>
      </View>
      {busy ? <ProgressBar value={progress} color={t.primary} /> : null}
    </Tap>
  );
}

// A thin bar along the bottom of a card. It fills as the download goes; when the size isn't known
// (a browser download), a piece of it sweeps across instead.
function ProgressBar({ value, color }: { value: number | null; color: string }) {
  const reduced = useReducedMotion();
  const filled = useSharedValue(0);
  const sweep = useSharedValue(0);
  const known = value !== null;

  useEffect(() => {
    if (value !== null) filled.set(withTiming(value, { duration: 160, easing: Easing.linear }));
  }, [value, filled]);
  useEffect(() => {
    if (known || reduced) return;
    sweep.set(0);
    sweep.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1));
    return () => cancelAnimation(sweep);
  }, [known, reduced, sweep]);

  // Out of the layout and with nothing inside, so changing its width moves nothing else.
  const style = useAnimatedStyle(() => {
    if (known) return { left: '0%', width: `${filled.get() * 100}%`, opacity: 1 };
    // With reduced motion: a still bar, dimmed, in place of the sweep.
    if (reduced) return { left: '0%', width: '100%', opacity: 0.45 };
    return { left: `${-40 + sweep.get() * 140}%`, width: '40%', opacity: 1 };
  });
  return <Animated.View aria-hidden style={[{ position: 'absolute', bottom: 0, height: 3, borderRadius: 1.5, backgroundColor: color }, style]} />;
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
