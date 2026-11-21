// Where the app starts: mail when an account is connected, otherwise the welcome screen.
import { ActivityIndicator } from 'react-native';
import { Redirect } from 'expo-router';
import { useAccounts } from '@/accounts/AccountProvider';
import { Centered } from '@/components/ui';
import { useTheme } from '@/lib/theme';

export default function Start() {
  const { ready, api } = useAccounts();
  const t = useTheme();
  if (!ready) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  return <Redirect href={api ? '/inbox' : '/welcome'} />;
}
