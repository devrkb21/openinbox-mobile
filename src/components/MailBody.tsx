// A message body in a WebView that grows to fit it. Links open in the phone's browser; nothing
// else may load in the view.
import { useState } from 'react';
import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { mailDocument, REPORT_HEIGHT } from '@/lib/html';

export function MailBody({ html, text, remoteImages, dark }: { html: string | null; text: string; remoteImages: boolean; dark: boolean }) {
  const [height, setHeight] = useState(60);
  return (
    <WebView
      originWhitelist={['about:blank']}
      source={{ html: mailDocument({ html, text }, { remoteImages, dark }) }}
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
