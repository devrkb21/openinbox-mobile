// The files going out with a message being written: how many and how big, then a row of cards to
// swipe through, each with a button to take the file off.
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { File, FileArchive, FileSpreadsheet, FileText, Film, Image as ImageIcon, Music, Paperclip, X, type LucideIcon } from 'lucide-react-native';
import { fileKind } from '@/lib/attachments';
import { fileSize } from '@/lib/base64';
import { attachmentSummary, fileLook, type FileLook, type PendingFile } from '@/lib/compose';
import { useTheme } from '@/lib/theme';
import { Icon, motion, radius, space, Tap, Txt } from '@/ui';

const ICONS: Record<FileLook, LucideIcon> = { image: ImageIcon, video: Film, audio: Music, pdf: FileText, sheet: FileSpreadsheet, archive: FileArchive, text: FileText, file: File };
const TILE = 40;

export function AttachmentChips({ files, onRemove, disabled }: { files: PendingFile[]; onRemove: (key: string) => void; disabled?: boolean }) {
  const t = useTheme();
  if (!files.length) return null;
  return (
    <View style={styles.block}>
      <View style={styles.summary}>
        <Icon icon={Paperclip} size={14} color={t.muted} />
        <Txt variant="caption" color={t.muted}>
          {attachmentSummary(files)}
        </Txt>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.cards}>
        {files.map((f) => (
          <FileCard key={f.key} file={f} onRemove={() => onRemove(f.key)} disabled={disabled} />
        ))}
      </ScrollView>
    </View>
  );
}

function FileCard({ file: f, onRemove, disabled }: { file: PendingFile; onRemove: () => void; disabled?: boolean }) {
  const t = useTheme();
  const look = fileLook(f.filename, f.contentType);
  const kind = fileKind(f.filename, f.contentType);
  return (
    // The cards after a removed one slide over instead of jumping.
    <Animated.View
      entering={FadeIn.duration(motion.fast)}
      exiting={FadeOut.duration(motion.fast)}
      layout={LinearTransition.duration(motion.base)}
      style={[styles.card, { backgroundColor: t.surface, borderColor: t.borderStrong }]}
    >
      {look === 'image' && f.source.kind === 'uri' ? (
        // A picked photo shows itself. One forwarded from the server isn't downloaded for this.
        <Image source={{ uri: f.source.uri }} resizeMode="cover" accessibilityIgnoresInvertColors style={[styles.tile, { backgroundColor: t.surface2 }]} />
      ) : (
        <View style={[styles.tile, { backgroundColor: t.surface2 }]}>
          <Icon icon={ICONS[look]} size={20} color={t.muted} />
        </View>
      )}
      <View style={styles.text}>
        <Txt variant="callout" weight="medium" numberOfLines={1} ellipsizeMode="middle">
          {f.filename}
        </Txt>
        <Txt variant="caption" color={t.muted} numberOfLines={1}>
          {f.size > 0 ? `${kind} · ${fileSize(f.size)}` : kind}
        </Txt>
      </View>
      <Tap accessibilityRole="button" accessibilityLabel={`Remove ${f.filename}`} onPress={onRemove} disabled={disabled} hitSlop={6} scale={0.88} style={styles.remove}>
        <Icon icon={X} size={16} color={t.muted} strokeWidth={2} />
      </Tap>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  block: { paddingTop: space.md, gap: space.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg },
  cards: { paddingHorizontal: space.lg, gap: space.sm },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, width: 208, height: TILE + space.sm * 2, paddingLeft: space.sm, paddingRight: space.xs, borderWidth: 1, borderRadius: radius.md },
  tile: { width: TILE, height: TILE, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 1 },
  remove: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
