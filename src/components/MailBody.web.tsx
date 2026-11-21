// The web build's version: a sandboxed iframe (no scripts) with the same document.
import { createElement, useState } from 'react';
import { mailDocument } from '@/lib/html';

export function MailBody({ html, text, remoteImages, dark }: { html: string | null; text: string; remoteImages: boolean; dark: boolean }) {
  const [height, setHeight] = useState(80);
  return createElement('iframe', {
    title: 'Message',
    srcDoc: mailDocument({ html, text }, { remoteImages, dark }),
    // allow-same-origin only lets this page measure the frame's height; scripts stay off.
    sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox',
    style: { width: '100%', height, border: 0, background: 'transparent' },
    onLoad: (e: { currentTarget: HTMLIFrameElement }) => {
      const doc = e.currentTarget.contentDocument;
      if (doc) setHeight(Math.min(doc.documentElement.scrollHeight + 4, 20000));
    },
  });
}
