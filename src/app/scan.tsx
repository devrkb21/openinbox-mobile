// Scanning the QR code OpenInbox shows under Settings → Devices → Connect a phone. The camera is
// used for nothing else, and only while this screen is open.
import { useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { Camera, CircleAlert, Keyboard, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { ApiError } from '@/api/client';
import { parsePairLink } from '@/api/pairing';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { APP_BAR_HEIGHT, AppBar, Button, EmptyState, goBack, Icon, IconButton, radius, space, Tap, Txt } from '@/ui';

const NOT_OURS = "That isn't an OpenInbox code. In OpenInbox, open Settings → Devices → Connect a phone.";

// Over the camera everything is white on black, whatever the theme: the picture behind is unknown.
const WHITE = '#ffffff';
const BLACK = '#000000';
const DIM = 0.6;
const BAR = 'rgba(0,0,0,0.25)';
const GLASS = 'rgba(255,255,255,0.16)';
const GLASS_EDGE = 'rgba(255,255,255,0.24)';
const PILL = 'rgba(0,0,0,0.78)';

const BUTTON_HEIGHT = 50;
const CORNER = 28;
const BRACKET = 22;

interface Frame {
  x: number;
  y: number;
  size: number;
}

// The square to aim with, centred between the bar and the button.
function frameIn(width: number, height: number, top: number, bottom: number): Frame {
  const size = Math.max(180, Math.min(280, width - 2 * 44));
  return { x: (width - size) / 2, y: top + Math.max(0, (height - top - bottom - size) / 2), size };
}

// The picture dimmed everywhere but a rounded window, with a bracket on each of its corners.
function Viewfinder({ width, height, frame }: { width: number; height: number; frame: Frame }) {
  const { x, y, size } = frame;
  const r = CORNER;
  const side = size - 2 * r;
  const right = x + size;
  const bottom = y + size;
  const hole = `M${x + r} ${y}h${side}a${r} ${r} 0 0 1 ${r} ${r}v${side}a${r} ${r} 0 0 1 ${-r} ${r}h${-side}a${r} ${r} 0 0 1 ${-r} ${-r}v${-side}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
  const arc = `A${r} ${r} 0 0 1`;
  const brackets = [
    `M${x} ${y + r + BRACKET}V${y + r}${arc} ${x + r} ${y}H${x + r + BRACKET}`,
    `M${right - r - BRACKET} ${y}H${right - r}${arc} ${right} ${y + r}V${y + r + BRACKET}`,
    `M${right} ${bottom - r - BRACKET}V${bottom - r}${arc} ${right - r} ${bottom}H${right - r - BRACKET}`,
    `M${x + r + BRACKET} ${bottom}H${x + r}${arc} ${x} ${bottom - r}V${bottom - r - BRACKET}`,
  ];
  return (
    <Svg width={width} height={height} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Path d={`M0 0H${width}V${height}H0Z${hole}`} fill={BLACK} fillOpacity={DIM} fillRule="evenodd" />
      {brackets.map((d) => (
        <Path key={d} d={d} stroke={WHITE} strokeWidth={4} strokeLinecap="round" fill="none" />
      ))}
    </Svg>
  );
}

export default function Scan() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState('');
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const done = useRef(false);
  // The camera reports the same code many times a second: buzz once for each wrong one.
  const refused = useRef('');

  const typeInstead = () => router.replace('/pair');

  const refuse = (data: string, message: string) => {
    if (refused.current !== data) haptics.warning();
    refused.current = data;
    setError(message);
  };

  const onScanned = ({ data }: BarcodeScanningResult) => {
    if (done.current) return;
    try {
      const link = parsePairLink(data);
      if (!link) {
        refuse(data, NOT_OURS);
        return;
      }
      done.current = true;
      haptics.success();
      router.replace({ pathname: '/pair', params: { server: link.server, code: link.code } });
    } catch (e) {
      refuse(data, e instanceof ApiError ? e.message : String(e));
    }
  };

  // The phone answers at once whether the camera is allowed: nothing to show but the page.
  if (!permission) {
    return (
      <View style={{ flex: 1, backgroundColor: t.surface }}>
        <AppBar back="close" />
      </View>
    );
  }
  if (!permission.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: t.surface }}>
        <AppBar back="close" />
        <View style={{ flex: 1, justifyContent: 'center', paddingBottom: insets.bottom + APP_BAR_HEIGHT }}>
          <EmptyState
            icon={Camera}
            tone="primary"
            title="Allow the camera"
            text={
              permission.canAskAgain
                ? 'OpenInbox uses the camera only to scan the code that connects this phone.'
                : "The camera is turned off for OpenInbox. Turn it on in the phone's settings, or type the code instead."
            }
            action={
              <View style={{ gap: space.sm }}>
                {permission.canAskAgain ? <Button title="Allow camera" onPress={() => void requestPermission()} /> : <Button title="Open settings" onPress={() => void Linking.openSettings()} />}
                <Button title="Enter code manually" kind="secondary" onPress={typeInstead} />
              </View>
            }
          />
        </View>
      </View>
    );
  }

  const top = insets.top + APP_BAR_HEIGHT;
  const bottom = insets.bottom + space.lg + BUTTON_HEIGHT + space.lg;
  const frame = box ? frameIn(box.width, box.height, top, bottom) : null;
  return (
    <View style={{ flex: 1, backgroundColor: BLACK }} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <StatusBar style="light" />
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />
      {box && frame ? (
        <>
          <Viewfinder width={box.width} height={box.height} frame={frame} />
          <View pointerEvents="none" style={{ position: 'absolute', left: space.xxl, right: space.xxl, bottom: box.height - frame.y + space.xl, alignItems: 'center' }}>
            <Txt variant="body" weight="medium" color={WHITE} align="center" style={{ maxWidth: 300 }}>
              Point the camera at the code in OpenInbox on your computer.
            </Txt>
          </View>
          {error ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: space.xxl, right: space.xxl, top: frame.y + frame.size + space.xl, alignItems: 'center' }}>
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: 340, paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.lg, backgroundColor: PILL }}
              >
                <Icon icon={CircleAlert} size={18} color={t.danger} />
                <Txt variant="callout" weight="medium" color={WHITE} style={{ flexShrink: 1 }}>
                  {error}
                </Txt>
              </View>
            </View>
          ) : null}
        </>
      ) : null}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <AppBar
          background={BAR}
          left={<IconButton icon={X} label="Close" color={WHITE} onPress={goBack} />}
          center={
            <Txt variant="headline" color={WHITE} numberOfLines={1} accessibilityRole="header">
              Scan code
            </Txt>
          }
        />
      </View>
      <View style={{ position: 'absolute', left: space.xxl, right: space.xxl, bottom: insets.bottom + space.lg, alignItems: 'center' }}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Enter code manually"
          onPress={typeInstead}
          haptic
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: space.sm,
            width: '100%',
            maxWidth: 360,
            height: BUTTON_HEIGHT,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: GLASS_EDGE,
            backgroundColor: GLASS,
          }}
        >
          <Icon icon={Keyboard} size={18} color={WHITE} strokeWidth={2} />
          <Txt variant="body" weight="semibold" color={WHITE}>
            Enter code manually
          </Txt>
        </Tap>
      </View>
    </View>
  );
}
