import { describeDevice } from '../device-name';
import { participantsLabel, parseRecipients, quote, replySubject, shortDate } from '../format';
import { hasRemoteImages, mailDocument } from '../html';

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
  it('blocks scripts always, and remote images until allowed', () => {
    const blocked = mailDocument({ html: '<p>Hi</p>', text: '' }, { remoteImages: false, dark: false });
    expect(blocked).toContain("default-src 'none'; img-src data: cid:;");
    expect(blocked).not.toContain('script-src');
    const allowed = mailDocument({ html: '<p>Hi</p>', text: '' }, { remoteImages: true, dark: false });
    expect(allowed).toContain('img-src data: cid: https: http:;');
  });

  it('escapes a text-only message, also when its HTML is empty', () => {
    const doc = mailDocument({ html: null, text: '<script>alert(1)</script> & more' }, { remoteImages: false, dark: true });
    expect(doc).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; more');
    expect(doc).not.toContain('<script>');
    expect(mailDocument({ html: '', text: 'Thanks, paid today.' }, { remoteImages: false, dark: false })).toContain('<pre class="oi-text">Thanks, paid today.</pre>');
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
