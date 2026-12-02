// Sizes shared by every screen: spacing, radii, type and motion. Colors are in lib/theme.ts.
import { Platform, type TextStyle } from 'react-native';

// A 4-point grid.
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

// Inter, loaded in app/_layout.tsx. A custom font has one family per weight on Android, so weight
// is picked by family, never by fontWeight.
export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' }) as string,
} as const;

export type Weight = 'regular' | 'medium' | 'semibold' | 'bold';

// The type scale. Inter reads best slightly tightened at large sizes.
export const type = {
  display: { fontSize: 30, lineHeight: 36, letterSpacing: -0.6, fontFamily: font.bold },
  title: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontFamily: font.bold },
  headline: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2, fontFamily: font.semibold },
  body: { fontSize: 15, lineHeight: 22, letterSpacing: -0.1, fontFamily: font.regular },
  callout: { fontSize: 14, lineHeight: 20, letterSpacing: -0.05, fontFamily: font.regular },
  caption: { fontSize: 12.5, lineHeight: 17, fontFamily: font.regular },
  overline: { fontSize: 11.5, lineHeight: 16, letterSpacing: 0.6, fontFamily: font.semibold, textTransform: 'uppercase' },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

// Something to tap is at least this tall and wide.
export const HIT = 44;

// Springs and durations, so motion feels the same everywhere.
export const motion = {
  // A press: quick and tight.
  press: { damping: 18, stiffness: 420, mass: 0.6 },
  // A sheet or a drawer settling.
  sheet: { damping: 26, stiffness: 300, mass: 0.9 },
  fast: 140,
  base: 220,
} as const;

// A soft shadow under floating things (the compose button, sheets, toasts).
export const shadow = (level: 1 | 2 = 1) =>
  Platform.select({
    android: { elevation: level === 1 ? 3 : 8 },
    default: {
      shadowColor: '#000',
      shadowOpacity: level === 1 ? 0.1 : 0.18,
      shadowRadius: level === 1 ? 8 : 20,
      shadowOffset: { width: 0, height: level === 1 ? 2 : 8 },
    },
  }) as object;
