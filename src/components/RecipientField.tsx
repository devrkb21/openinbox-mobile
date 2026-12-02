// A To, Cc or Bcc row of the compose screen: the finished recipients as chips, then the address
// being typed. A chip's X takes it off; tapping the chip puts it back in the input to correct.
import { useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { CircleAlert, X } from 'lucide-react-native';
import type { Address } from '@/api/types';
import { commitRecipients, editRecipient, recipientLabel, removeLastRecipient, removeRecipient, typeRecipients, type RecipientValue } from '@/lib/compose';
import { isEmail } from '@/lib/format';
import { useTheme } from '@/lib/theme';
import { font, Icon, motion, radius, space, Tap, Txt, type } from '@/ui';

// Shared with the screen's other rows, so labels and values line up.
export const FIELD_ROW = 54;
export const FIELD_LABEL = 52;
const CHIP = 32;

export function RecipientField({
  label,
  value,
  onChange,
  right,
  autoFocus,
  inputRef,
  onNext,
}: {
  label: string;
  value: RecipientValue;
  // Takes an updater, so a blur and a tap landing together don't overwrite each other.
  onChange: (update: (value: RecipientValue) => RecipientValue) => void;
  // Sits at the end of the row, e.g. the button that shows Cc and Bcc.
  right?: ReactNode;
  autoFocus?: boolean;
  // For the screen to put the cursor here itself.
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  // Enter with nothing typed moves on to the next field.
  onNext?: () => void;
}) {
  const t = useTheme();
  const own = useRef<ComponentRef<typeof TextInput>>(null);
  const input = inputRef ?? own;
  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} style={styles.row}>
      <View style={styles.label}>
        <Txt variant="callout" color={t.muted}>
          {label}
        </Txt>
      </View>
      <View style={styles.chips}>
        {value.chips.map((a, i) => (
          <RecipientChip
            key={a.address.toLowerCase()}
            person={a}
            onEdit={() => {
              onChange((v) => editRecipient(v, i));
              input.current?.focus();
            }}
            onRemove={() => onChange((v) => removeRecipient(v, i))}
          />
        ))}
        <TextInput
          ref={input}
          value={value.text}
          onChangeText={(text) => onChange((v) => typeRecipients(v, text))}
          onBlur={() => onChange(commitRecipients)}
          onSubmitEditing={() => {
            if (value.text.trim()) onChange(commitRecipients);
            else onNext?.();
          }}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === 'Backspace' && !value.text) onChange(removeLastRecipient);
          }}
          // Enter finishes an address; the keyboard stays for the next one.
          submitBehavior="submit"
          returnKeyType="next"
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          keyboardType="email-address"
          inputMode="email"
          selectionColor={t.primary}
          cursorColor={t.primary}
          accessibilityLabel={label}
          style={[styles.input, { color: t.text }]}
        />
      </View>
      {right ? <View style={styles.right}>{right}</View> : <View style={styles.gutter} />}
    </Pressable>
  );
}

function RecipientChip({ person, onEdit, onRemove }: { person: Address; onEdit: () => void; onRemove: () => void }) {
  const t = useTheme();
  const valid = isEmail(person.address);
  const label = recipientLabel(person) || '?';
  return (
    // Fades in rather than popping: the row often grows by a line as it appears.
    <Animated.View entering={FadeIn.duration(motion.fast)} style={[styles.chip, { backgroundColor: valid ? t.surface2 : t.dangerSoft }]}>
      <Tap
        accessibilityRole="button"
        accessibilityLabel={valid ? `${label}, ${person.address}` : `${label}, not an email address`}
        accessibilityHint="Edits this recipient"
        onPress={onEdit}
        scale={0.97}
        style={styles.chipBody}
      >
        {valid ? null : <Icon icon={CircleAlert} size={15} color={t.danger} />}
        <Txt variant="callout" weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </Txt>
      </Tap>
      <Tap accessibilityRole="button" accessibilityLabel={`Remove ${label}`} onPress={onRemove} hitSlop={{ top: 6, bottom: 6, right: 6 }} scale={0.88} style={styles.chipRemove}>
        <Icon icon={X} size={14} color={valid ? t.muted : t.danger} strokeWidth={2} />
      </Tap>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', minHeight: FIELD_ROW, paddingLeft: space.lg, paddingRight: space.xs },
  // As tall as a one-line row, so the label stays on the first line when the chips wrap.
  label: { width: FIELD_LABEL, height: FIELD_ROW, justifyContent: 'center' },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingVertical: (FIELD_ROW - CHIP) / 2 },
  // Wide enough to type in; wraps to its own line when the chips leave less.
  input: { flexGrow: 1, flexShrink: 1, flexBasis: 120, minWidth: 120, height: CHIP, padding: 0, fontFamily: font.regular, fontSize: 16, letterSpacing: type.body.letterSpacing },
  right: { height: FIELD_ROW, justifyContent: 'center' },
  // Without a button at the end, the chips stop at the screen's gutter.
  gutter: { width: space.md },
  chip: { flexDirection: 'row', alignItems: 'center', height: CHIP, maxWidth: '100%', borderRadius: radius.pill },
  chipBody: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, height: CHIP, paddingLeft: space.md },
  chipRemove: { width: 30, height: CHIP, alignItems: 'center', justifyContent: 'center' },
});
