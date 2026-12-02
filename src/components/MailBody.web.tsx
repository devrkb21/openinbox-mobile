// The web build's version: a sandboxed iframe (no scripts) with the same document.
import { createElement, useMemo, useState } from 'react';
import { mailDocument, mailTheme } from '@/lib/html';
import { useTheme } from '@/lib/theme';

export function MailBody({ html, text, remoteImages }: { html: string | null; text: string; remoteImages: boolean }) {
  const t = useTheme();
  const [height, setHeight] = useState(80);
  const page = useMemo(() => mailDocument({ html, text }, { remoteImages, theme: mailTheme(t) }), [html, text, remoteImages, t]);
  return createElement('iframe', {
    title: 'Message',
    srcDoc: page,
    // allow-same-origin only lets this page measure the frame's height; scripts stay off.
    sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox',
    style: { display: 'block', width: '100%', height, border: 0, background: 'transparent' },
    onLoad: (e: { currentTarget: HTMLIFrameElement }) => {
      const doc = e.currentTarget.contentDocument;
      if (doc) setHeight(Math.min(doc.documentElement.scrollHeight + 4, 20000));
    },
  });
}
