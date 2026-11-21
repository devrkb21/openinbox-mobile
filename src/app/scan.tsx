// Scanning the QR code OpenInbox shows under Settings → Devices → Connect a phone. The camera is
// used for nothing else, and only while this screen is open.
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { ApiError } from '@/api/client';
import { parsePairLink } from '@/api/pairing';
import { Button, Centered } from '@/components/ui';
import { useTheme } from '@/lib/theme';

const NOT_OURS = "That isn't an OpenInbox code. In OpenInbox, open Settings → Devices → Connect a phone.";

export default function Scan() {
  const t = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState('');
  const done = useRef(false);

  const onScanned = ({ data }: BarcodeScanningResult) => {
    if (done.current) return;
    try {
      const link = parsePairLink(data);
      if (!link) {
        setError(NOT_OURS);
        return;
      }
      done.current = true;
      router.replace({ pathname: '/pair', params: { server: link.server, code: link.code } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    }
  };

  if (!permission) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (!permission.granted) {
    return (
      <Centered>
        <Text style={[styles.title, { color: t.text }]}>Allow the camera</Text>
        <Text style={[styles.text, { color: t.muted }]}>OpenInbox uses the camera only to scan the code that connects this phone.</Text>
        {permission.canAskAgain ? (
          <Button title="Allow camera" onPress={requestPermission} style={styles.wide} />
        ) : (
          <Button title="Open settings" onPress={() => Linking.openSettings()} style={styles.wide} />
        )}
        <Button title="Type the code instead" kind="secondary" onPress={() => router.replace('/pair')} style={styles.wide} />
      </Centered>
    );
  }
  return (
    <View style={styles.root}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />
      <View style={styles.overlay} pointerEvents="box-none">
        <Text style={styles.hint}>Point the camera at the code in OpenInbox on your computer.</Text>
        <View style={styles.frame} />
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Button title="Type the code instead" kind="secondary" onPress={() => router.replace('/pair')} style={styles.wide} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 24 },
  frame: { width: 240, height: 240, borderWidth: 3, borderColor: '#ffffff', borderRadius: 20 },
  hint: { color: '#fff', fontSize: 16, textAlign: 'center', fontWeight: '500' },
  error: { color: '#fff', backgroundColor: 'rgba(220,38,38,0.9)', padding: 10, borderRadius: 8, overflow: 'hidden', textAlign: 'center' },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  text: { fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 360 },
  wide: { alignSelf: 'stretch', maxWidth: 360, width: '100%' },
});
