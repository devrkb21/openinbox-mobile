// Mail bodies are shown in a sandboxed web view. The page's Content-Security-Policy allows no
// scripts and, until the reader allows them, no remote images (they can track when mail is opened).
import type { Theme } from './theme';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The app's colors for the page, so mail reads like the rest of the screen in light and dark.
export interface MailTheme {
  dark: boolean;
  background: string;
  text: string;
  // Quoted text.
  muted: string;
  link: string;
  // The bar beside a quote, and rules.
  line: string;
  // Behind code.
  tint: string;
}

export function mailTheme(t: Theme): MailTheme {
  return { dark: t.dark, background: t.surface, text: t.text, muted: t.muted, link: t.primary, line: t.borderStrong, tint: t.surface2 };
}

// A color goes into the page's style block: anything that could end a declaration is dropped.
const color = (value: string) => value.replace(/[^#\w(),.%\s-]/g, '');

// Inter isn't available inside the web view, so the body uses the phone's own interface font at
// the size and line height of the app's body text.
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';

export function mailDocument(body: { html: string | null; text: string }, opts: { remoteImages: boolean; theme: MailTheme }): string {
  const images = opts.remoteImages ? 'data: cid: https: http:' : 'data: cid:';
  const csp = `default-src 'none'; img-src ${images}; style-src 'unsafe-inline'; font-src data:; media-src 'none'; frame-src 'none'; form-action 'none'`;
  // Sent mail written as plain text has an empty HTML body: show its text then.
  const content = body.html?.trim() ? body.html : `<pre class="oi-text">${escape(body.text)}</pre>`;
  const scheme = opts.theme.dark ? 'dark' : 'light';
  const c = {
    background: color(opts.theme.background),
    text: color(opts.theme.text),
    muted: color(opts.theme.muted),
    link: color(opts.theme.link),
    line: color(opts.theme.line),
    tint: color(opts.theme.tint),
  };
  // The mail's own styles come later in the page and win, except where a rule is !important:
  // those keep wide images and tables inside the screen, and quotes looking like quotes.
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="${scheme}">
<base target="_blank">
<style>
:root{color-scheme:${scheme}}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
html,body{margin:0;padding:0;background:${c.background};color:${c.text}}
body{padding:2px 0;font:15px/1.55 ${FONT};word-wrap:break-word;overflow-wrap:anywhere;-webkit-font-smoothing:antialiased}
.oi-body{overflow-x:auto;overflow-y:hidden}
.oi-body>:first-child{margin-top:0}
.oi-body>:last-child{margin-bottom:0}
img,video,svg,canvas{max-width:100%!important;height:auto}
table{max-width:100%!important}
td,th{overflow-wrap:anywhere}
a{color:${c.link};text-underline-offset:2px}
blockquote{margin:12px 0!important;padding:0 0 0 12px!important;border:0!important;border-left:2px solid ${c.line}!important;color:${c.muted}}
blockquote blockquote{margin:8px 0!important}
.gmail_attr{color:${c.muted};font-size:13px}
hr{border:0;border-top:1px solid ${c.line};margin:16px 0}
ul,ol{padding-left:24px}
pre,code{font:13px/1.5 ${MONO}}
pre{white-space:pre-wrap;max-width:100%;overflow-x:auto;background:${c.tint};border-radius:8px;padding:10px 12px}
pre.oi-text{font:inherit;margin:0;padding:0;background:none;border-radius:0}
</style></head><body><div class="oi-body">${content}</div></body></html>`;
}

// Whether the HTML would load anything remote that the policy blocks, to offer "Load images".
export function hasRemoteImages(html: string | null): boolean {
  if (!html) return false;
  return /<img[^>]+src\s*=\s*["']?https?:/i.test(html) || /url\(\s*["']?https?:/i.test(html);
}

// Measures the page and reports its height to the app, so the view can grow to fit. Runs as the
// app's own injected script: the page's policy still blocks scripts in the mail.
export const REPORT_HEIGHT = `(function(){
  function send(){ window.ReactNativeWebView.postMessage(String(Math.ceil(document.documentElement.scrollHeight))); }
  send(); window.addEventListener('load', send);
  if (window.ResizeObserver) new ResizeObserver(send).observe(document.body);
  setTimeout(send, 300); setTimeout(send, 1200);
})(); true;`;
