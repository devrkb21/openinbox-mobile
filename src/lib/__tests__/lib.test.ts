import { describeDevice } from '../device-name';
import { participantsLabel, parseRecipients, quote, replySubject, shortDate } from '../format';
import { hasRemoteImages, mailDocument, mailTheme } from '../html';
import type { Theme } from '../theme';

describe('format', () => {
  it('labels participants, newest last', () => {
    expect(participantsLabel([])).toBe('(nobody)');
    expect(participantsLabel([{ name: 'Ann', address: 'ann@x.test' }, { name: '', address: 'bob@x.test' }])).toBe('Ann, bob@x.test');
    expect(
      participantsLabel([
        { name: 'A', address: 'a@x.test' },
        { name: 'B', address: 'b@x.test' },
        { name: 'C', address: 'c@x.test' },
      ]),
    ).toBe('B, C +1');
  });

  it('shows the time today, the day this year, the date before', () => {
    const now = new Date(2026, 10, 21, 15, 0);
    expect(shortDate(new Date(2026, 10, 21, 9, 5).getTime(), now)).toBe('09:05');
    expect(shortDate(new Date(2026, 2, 3).getTime(), now)).toBe('3 Mar');
    expect(shortDate(new Date(2025, 11, 31).getTime(), now)).toBe('31/12/2025');
  });

  it('parses recipients typed by hand', () => {
    expect(parseRecipients('ann@x.test, "Bob B" <bob@x.test>; ')).toEqual([
      { name: '', address: 'ann@x.test' },
      { name: 'Bob B', address: 'bob@x.test' },
    ]);
  });

  it('prepares replies', () => {
    expect(replySubject('Invoice')).toBe('Re: Invoice');
    expect(replySubject('RE: Invoice')).toBe('RE: Invoice');
    expect(quote('Hi\nThere', { name: 'Ann', address: 'ann@x.test' }, 0)).toContain('Ann <ann@x.test> wrote:\n> Hi\n> There');
  });
});

describe('html', () => {
  const light = { dark: false, background: '#ffffff', text: '#16161a', muted: '#5d5d69', link: '#4f46e5', line: '#dcdce3', tint: '#f1f1f4' };
  const dark = { dark: true, background: '#111114', text: '#f2f2f5', muted: '#a3a3af', link: '#7c7cf8', line: '#2e2e36', tint: '#1b1b20' };

  it('blocks scripts always, and remote images until allowed', () => {
    const blocked = mailDocument({ html: '<p>Hi</p>', text: '' }, { remoteImages: false, theme: light });
    expect(blocked).toContain("default-src 'none'; img-src data: cid:;");
    expect(blocked).not.toContain('script-src');
    const allowed = mailDocument({ html: '<p>Hi</p>', text: '' }, { remoteImages: true, theme: light });
    expect(allowed).toContain('img-src data: cid: https: http:;');
  });

  it('escapes a text-only message, also when its HTML is empty', () => {
    const doc = mailDocument({ html: null, text: '<script>alert(1)</script> & more' }, { remoteImages: false, theme: dark });
    expect(doc).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; more');
    expect(doc).not.toContain('<script>');
    expect(mailDocument({ html: '', text: 'Thanks, paid today.' }, { remoteImages: false, theme: light })).toContain('<pre class="oi-text">Thanks, paid today.</pre>');
  });

  it("uses the theme's colors, in light and dark", () => {
    const day = mailDocument({ html: '<p>Hi</p>', text: '' }, { remoteImages: false, theme: light });
    expect(day).toContain('background:#ffffff;color:#16161a');
    expect(day).toContain('a{color:#4f46e5');
    expect(day).toContain('color-scheme:light');
    const night = mailDocument({ html: '<p>Hi</p>', text: '' }, { remoteImages: false, theme: dark });
    expect(night).toContain('background:#111114;color:#f2f2f5');
    expect(night).toContain('a{color:#7c7cf8');
    expect(night).toContain('border-left:2px solid #2e2e36');
    expect(night).toContain('color-scheme:dark');
  });

  it('keeps a color from ending the style block', () => {
    const doc = mailDocument({ html: '<p>Hi</p>', text: '' }, { remoteImages: false, theme: { ...light, link: 'red}</style><script>alert(1)</script>' } });
    expect(doc).not.toContain('<script>');
    expect(doc.match(/<\/style>/g)).toHaveLength(1);
  });

  it('keeps wide images and tables inside the screen', () => {
    const doc = mailDocument({ html: '<table width="900"><tr><td><img src="cid:wide" width="900"></td></tr></table>', text: '' }, { remoteImages: false, theme: light });
    expect(doc).toContain('max-width:100%!important');
    expect(doc).toContain('table{max-width:100%!important}');
    expect(doc).toContain('<div class="oi-body"><table width="900">');
  });

  it('takes the page colors from the app theme', () => {
    const t = { dark: true, surface: '#111114', text: '#f2f2f5', muted: '#a3a3af', primary: '#7c7cf8', borderStrong: '#2e2e36', surface2: '#1b1b20' } as Theme;
    expect(mailTheme(t)).toEqual(dark);
  });

  it('spots remote images', () => {
    expect(hasRemoteImages('<img src="https://t.example/p.gif">')).toBe(true);
    expect(hasRemoteImages('<div style="background:url(https://x.test/a.png)">')).toBe(true);
    expect(hasRemoteImages('<img src="cid:logo">')).toBe(false);
    expect(hasRemoteImages(null)).toBe(false);
  });
});

describe('describeDevice', () => {
  const base = { os: 'android', brand: null, manufacturer: null, modelName: null, osName: null };
  it('names a phone by its make and model, not the name set in its settings', () => {
    expect(describeDevice({ ...base, brand: 'google', manufacturer: 'Google', modelName: 'Pixel 8' })).toBe('Google Pixel 8');
    expect(describeDevice({ ...base, brand: 'samsung', manufacturer: 'samsung', modelName: 'SM-S911B' })).toBe('Samsung SM-S911B');
    expect(describeDevice({ ...base, brand: 'Redmi', manufacturer: 'Xiaomi', modelName: 'Redmi Note 12' })).toBe('Redmi Note 12');
    expect(describeDevice({ ...base, os: 'ios', brand: 'Apple', manufacturer: 'Apple', modelName: 'iPhone 15 Pro' })).toBe('iPhone 15 Pro');
  });
  it('falls back when the model is unknown, and names a browser by its system', () => {
    expect(describeDevice({ ...base, manufacturer: 'OnePlus' })).toBe('OnePlus phone');
    expect(describeDevice(base)).toBe('Phone');
    expect(describeDevice({ ...base, os: 'web', osName: 'Linux' })).toBe('Browser on Linux');
  });
});
