// A message body in a WebView that grows to fit it, in the app's colors. Links open in the
// phone's browser; nothing else may load in the view.
import { useMemo, useState } from 'react';
import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { mailDocument, mailTheme, REPORT_HEIGHT } from '@/lib/html';
import { useTheme } from '@/lib/theme';

export function MailBody({ html, text, remoteImages }: { html: string | null; text: string; remoteImages: boolean }) {
  const t = useTheme();
  const [height, setHeight] = useState(60);
  // Built once per body and theme: a new page each render would reload the view.
  const page = useMemo(() => mailDocument({ html, text }, { remoteImages, theme: mailTheme(t) }), [html, text, remoteImages, t]);
  return (
    <WebView
      originWhitelist={['about:blank']}
      source={{ html: page }}
      style={{ height, backgroundColor: 'transparent' }}
      scrollEnabled={false}
      injectedJavaScript={REPORT_HEIGHT}
      onMessage={(e) => {
        const h = Number(e.nativeEvent.data);
        if (Number.isFinite(h) && h > 0) setHeight(Math.min(h + 4, 20000));
      }}
      onShouldStartLoadWithRequest={(req) => {
        if (req.url === 'about:blank' || req.url.startsWith('data:')) return true;
        if (/^(https?|mailto|tel):/i.test(req.url)) Linking.openURL(req.url).catch(() => undefined);
        return false;
      }}
      setSupportMultipleWindows={false}
      allowFileAccess={false}
      javaScriptCanOpenWindowsAutomatically={false}
    />
  );
}
