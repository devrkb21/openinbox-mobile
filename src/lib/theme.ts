// The app's colors, for light and dark mode. Neutral surfaces, one accent (the OpenInbox indigo),
// and soft tints of each signal color for badges and banners. Sizes, radii and type are in
// ui/tokens.ts.
import { useColorScheme } from 'react-native';
import { useSettings } from './settings';

export interface Theme {
  dark: boolean;
  // Surfaces, from the page up: bg (grouped pages), surface (lists, cards, bars), surface2 (fields,
  // chips, pressed rows), surface3 (pressed on surface2, skeletons).
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  // Hairlines between rows, and a stronger line for fields and cards.
  border: string;
  borderStrong: string;
  text: string;
  muted: string;
  faint: string;
  // The accent, text on it, and a tint of it with the text that sits on the tint.
  primary: string;
  primaryText: string;
  primarySoft: string;
  primarySoftText: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  star: string;
  // Behind sheets and dialogs.
  scrim: string;
  // A toast or a tooltip: dark in light mode, raised in dark mode.
  inverse: string;
  inverseText: string;
}

const light: Theme = {
  dark: false,
  bg: '#f4f4f6',
  surface: '#ffffff',
  surface2: '#f1f1f4',
  surface3: '#e7e7ec',
  border: '#ececf0',
  borderStrong: '#dcdce3',
  text: '#16161a',
  muted: '#5d5d69',
  faint: '#9494a1',
  primary: '#4f46e5',
  primaryText: '#ffffff',
  primarySoft: '#eeedff',
  primarySoftText: '#4338ca',
  danger: '#dc2626',
  dangerSoft: '#fdecec',
  success: '#15803d',
  successSoft: '#e6f6ec',
  warning: '#b45309',
  warningSoft: '#fdf3e1',
  star: '#f59e0b',
  scrim: 'rgba(10,10,14,0.45)',
  inverse: '#1c1c21',
  inverseText: '#ffffff',
};

const dark: Theme = {
  dark: true,
  bg: '#09090b',
  surface: '#111114',
  surface2: '#1b1b20',
  surface3: '#26262d',
  border: '#1f1f25',
  borderStrong: '#2e2e36',
  text: '#f2f2f5',
  muted: '#a3a3af',
  faint: '#6c6c79',
  primary: '#7c7cf8',
  primaryText: '#ffffff',
  primarySoft: '#1e1d3f',
  primarySoftText: '#b4b4ff',
  danger: '#f87171',
  dangerSoft: '#3a1717',
  success: '#4ade80',
  successSoft: '#12301d',
  warning: '#fbbf24',
  warningSoft: '#33260c',
  star: '#fbbf24',
  scrim: 'rgba(0,0,0,0.6)',
  inverse: '#2a2a31',
  inverseText: '#ffffff',
};

// The phone's light or dark mode, unless Settings picks one.
export function useTheme(): Theme {
  const scheme = useColorScheme();
  const { theme } = useSettings().settings;
  return (theme === 'system' ? scheme === 'dark' : theme === 'dark') ? dark : light;
}
