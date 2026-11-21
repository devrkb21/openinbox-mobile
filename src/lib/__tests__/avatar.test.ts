import { AVATAR_COLORS, avatarColor, initials, threadAvatar } from '../avatar';

describe('avatar', () => {
  it('takes initials from the name, else the address', () => {
    expect(initials({ name: 'Ann Smith', address: 'ann@x.test' })).toBe('AS');
    expect(initials({ name: 'Ann B. Smith', address: 'ann@x.test' })).toBe('AS');
    expect(initials({ name: 'ann', address: 'ann@x.test' })).toBe('A');
    expect(initials({ name: '', address: 'ann.smith@x.test' })).toBe('AS');
    expect(initials({ name: '  ', address: 'bob@x.test' })).toBe('B');
  });

  it('skips punctuation and asides, keeps other scripts', () => {
    expect(initials({ name: '"Ann Smith"', address: 'ann@x.test' })).toBe('AS');
    expect(initials({ name: 'Ann (via Slack)', address: 'ann@x.test' })).toBe('A');
    expect(initials({ name: 'Émile Zola', address: 'ez@x.test' })).toBe('ÉZ');
    expect(initials({ name: '山田 太郎', address: 'y@x.test' })).toBe('山太');
  });

  it('falls back to a question mark', () => {
    expect(initials(undefined)).toBe('?');
    expect(initials({ name: '---', address: '' })).toBe('?');
  });

  it('gives an address the same color every time, whatever its case', () => {
    const color = avatarColor('Ann@X.test');
    expect(AVATAR_COLORS).toContain(color);
    expect(avatarColor('ann@x.test')).toBe(color);
    expect(avatarColor(' ann@x.test ')).toBe(color);
  });

  it('spreads addresses over the colors', () => {
    const colors = new Set(Array.from({ length: 50 }, (_, i) => avatarColor(`person${i}@x.test`)));
    expect(colors.size).toBeGreaterThan(6);
  });

  it('shows the latest sender of a conversation', () => {
    const ann = { name: 'Ann', address: 'ann@x.test' };
    const bob = { name: 'Bob Jones', address: 'bob@x.test' };
    expect(threadAvatar([ann, bob])).toEqual({ initials: 'BJ', color: avatarColor('bob@x.test') });
    expect(threadAvatar([]).initials).toBe('?');
  });
});
