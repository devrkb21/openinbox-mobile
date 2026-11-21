// First screen: connect this phone to an OpenInbox server, by scanning the QR code OpenInbox shows
// on the computer, by typing the short code under it, or with an API key.
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui';
import { useTheme } from '@/lib/theme';

// The web build has no barcode scanner to rely on; it types the code instead.
const CAN_SCAN = Platform.OS !== 'web';

export default function Welcome() {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={[styles.logo, { backgroundColor: t.primary }]}>
          <Text style={styles.logoText}>OI</Text>
        </View>
        <Text style={[styles.title, { color: t.text }]}>OpenInbox</Text>
        <Text style={[styles.lead, { color: t.muted }]}>Your own email, on your own domains. Connect this phone to your OpenInbox to read and send mail here.</Text>
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.step, { color: t.text }]}>1. On your computer, open OpenInbox.</Text>
          <Text style={[styles.step, { color: t.text }]}>2. Go to Settings → Devices and click Connect a phone.</Text>
          <Text style={[styles.step, { color: t.text }]}>{CAN_SCAN ? '3. Scan the code it shows.' : '3. Type the code it shows.'}</Text>
        </View>
        {CAN_SCAN && <Button title="Scan QR code" onPress={() => router.push('/scan')} />}
        <Button title={CAN_SCAN ? 'Type the code instead' : 'Type the code'} kind={CAN_SCAN ? 'secondary' : 'primary'} onPress={() => router.push('/pair')} />
        <Text accessibilityRole="link" onPress={() => router.push('/connect')} style={[styles.link, { color: t.primary }]}>
          Connect with an API key
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 14, flexGrow: 1, justifyContent: 'center', maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  logoText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  title: { fontSize: 26, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginBottom: 4 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  step: { fontSize: 14, lineHeight: 20 },
  link: { fontSize: 14, fontWeight: '500', textAlign: 'center', paddingVertical: 8 },
});
