// Mail bodies are shown in a sandboxed web view. The page's Content-Security-Policy allows no
// scripts and, until the reader allows them, no remote images (they can track when mail is opened).

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function mailDocument(body: { html: string | null; text: string }, opts: { remoteImages: boolean; dark: boolean }): string {
  const images = opts.remoteImages ? 'data: cid: https: http:' : 'data: cid:';
  const csp = `default-src 'none'; img-src ${images}; style-src 'unsafe-inline'; font-src data:; media-src 'none'; frame-src 'none'; form-action 'none'`;
  // Sent mail written as plain text has an empty HTML body: show its text then.
  const content = body.html?.trim() ? body.html : `<pre class="oi-text">${escape(body.text)}</pre>`;
  const colors = opts.dark ? 'background:#111113;color:#ececf0;' : 'background:#ffffff;color:#1c1c21;';
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base target="_blank">
<style>
html,body{margin:0;padding:0;${colors}font:15px/1.5 -apple-system,system-ui,Roboto,sans-serif;word-wrap:break-word;overflow-wrap:anywhere}
body{padding:2px 0}
img{max-width:100%;height:auto}
table{max-width:100%}
pre.oi-text{white-space:pre-wrap;font:inherit;margin:0}
a{color:#6366f1}
blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #c7c7d1;color:#6b6b78}
</style></head><body>${content}</body></html>`;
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
