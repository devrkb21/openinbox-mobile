// Colors close to the OpenInbox web app, for light and dark mode.
import { useColorScheme } from 'react-native';
import { useSettings } from './settings';

export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  muted: string;
  faint: string;
  primary: string;
  primaryText: string;
  danger: string;
  success: string;
}

const light: Theme = {
  dark: false,
  bg: '#f7f7f8',
  surface: '#ffffff',
  surface2: '#f0f0f3',
  border: '#e4e4e9',
  text: '#1c1c21',
  muted: '#62626e',
  faint: '#9a9aa6',
  primary: '#4f46e5',
  primaryText: '#ffffff',
  danger: '#dc2626',
  success: '#16a34a',
};

const dark: Theme = {
  dark: true,
  bg: '#0b0b0d',
  surface: '#141417',
  surface2: '#1d1d22',
  border: '#2a2a31',
  text: '#ececf0',
  muted: '#a1a1ad',
  faint: '#6b6b78',
  primary: '#6366f1',
  primaryText: '#ffffff',
  danger: '#f87171',
  success: '#4ade80',
};

// The phone's light or dark mode, unless Settings picks one.
export function useTheme(): Theme {
  const scheme = useColorScheme();
  const { theme } = useSettings().settings;
  return (theme === 'system' ? scheme === 'dark' : theme === 'dark') ? dark : light;
}
