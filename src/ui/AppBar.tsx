// The bar at the top of a screen: back, a title (with an optional line under it), and actions on
// the right. Screens draw their own, so it can change with the screen (selection, search).
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ArrowLeft, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { IconButton } from './Icon';
import { space } from './tokens';
import { Txt } from './Txt';

export const APP_BAR_HEIGHT = 56;

// Back, or the mail list when there's nothing to go back to (a screen opened from a link).
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/inbox');
}

export function AppBar({
  title,
  subtitle,
  left,
  right,
  back = 'back',
  onBack,
  border = false,
  center,
  background,
}: {
  title?: string;
  subtitle?: string;
  // Replaces the back button.
  left?: ReactNode;
  right?: ReactNode;
  // 'close' shows an X, for screens that slide up; 'none' shows nothing.
  back?: 'back' | 'close' | 'none';
  onBack?: () => void;
  // A hairline under the bar, for screens whose content scrolls beneath it.
  border?: boolean;
  // Replaces the title, e.g. a search field.
  center?: ReactNode;
  background?: string;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: background ?? t.surface, borderBottomWidth: border ? 1 : 0, borderBottomColor: t.border }}>
      <View style={{ height: APP_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xs, gap: 2 }}>
        {left ?? (back === 'none' ? <View style={{ width: space.md }} /> : <IconButton icon={back === 'close' ? X : ArrowLeft} label={back === 'close' ? 'Close' : 'Back'} onPress={onBack ?? goBack} />)}
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: space.xs }}>
          {center ?? (
            <>
              {title ? (
                <Txt variant="headline" numberOfLines={1} accessibilityRole="header">
                  {title}
                </Txt>
              ) : null}
              {subtitle ? (
                <Txt variant="caption" color={t.muted} numberOfLines={1}>
                  {subtitle}
                </Txt>
              ) : null}
            </>
          )}
        </View>
        {right ? <View style={{ flexDirection: 'row', alignItems: 'center' }}>{right}</View> : null}
      </View>
    </View>
  );
}
