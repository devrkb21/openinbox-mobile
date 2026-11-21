import { laterOptions } from '../later';
import { base64Size, bytesToBase64, fileSize } from '../base64';

describe('laterOptions', () => {
  it('offers later today, tomorrow, the weekend and next week on a weekday morning', () => {
    const wed = new Date(2026, 10, 18, 9, 30); // Wednesday
    const o = laterOptions(wed);
    expect(o.map((x) => x.label)).toEqual(['Later today', 'Tomorrow morning', 'This weekend', 'Next week']);
    expect(new Date(o[0].at).getHours()).toBe(12);
    expect(new Date(o[1].at)).toEqual(new Date(2026, 10, 19, 8, 0));
    expect(new Date(o[2].at)).toEqual(new Date(2026, 10, 21, 9, 0));
    expect(new Date(o[3].at)).toEqual(new Date(2026, 10, 23, 8, 0));
  });
  it('drops later today in the evening, and the weekend on a weekend', () => {
    const satEvening = new Date(2026, 10, 21, 19, 0);
    expect(laterOptions(satEvening).map((x) => x.label)).toEqual(['Tomorrow morning', 'Next week']);
    expect(new Date(laterOptions(satEvening)[1].at)).toEqual(new Date(2026, 10, 23, 8, 0));
  });
});

describe('base64', () => {
  it('encodes bytes and measures them', () => {
    const bytes = new TextEncoder().encode('hello world');
    expect(bytesToBase64(bytes)).toBe('aGVsbG8gd29ybGQ=');
    expect(base64Size('aGVsbG8gd29ybGQ=')).toBe(11);
    expect(fileSize(11)).toBe('11 bytes');
    expect(fileSize(2048)).toBe('2 KB');
    expect(fileSize(1572864)).toBe('1.5 MB');
  });
});
