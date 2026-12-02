// Where the app starts: mail when an account is connected, otherwise the welcome screen.
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAccounts } from '@/accounts/AccountProvider';
import { useTheme } from '@/lib/theme';

export default function Start() {
  const { ready, api } = useAccounts();
  const t = useTheme();
  // The splash screen covers startup, so there's nothing to draw but the page behind it.
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  return <Redirect href={api ? '/inbox' : '/welcome'} />;
}
