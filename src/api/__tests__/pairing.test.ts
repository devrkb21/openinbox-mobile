import { ApiError } from '../client';
import { claimPairing, collectPairing, formatShortCode, parsePairLink, waitForApproval } from '../pairing';

const SERVER = 'https://mail.example.com';
const device = { name: 'Pixel 8', platform: 'android' as const };

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('parsePairLink', () => {
  it('reads the QR code OpenInbox shows', () => {
    expect(parsePairLink('openinbox://pair?v=1&server=https%3A%2F%2Fmail.example.com&code=abc_DEF-123')).toEqual({ server: SERVER, code: 'abc_DEF-123' });
    expect(parsePairLink('  openinbox://pair/?v=1&server=mail.example.com&code=x ')).toEqual({ server: SERVER, code: 'x' });
  });

  it("ignores codes that aren't OpenInbox's, and asks for an update for newer ones", () => {
    expect(parsePairLink('https://example.com')).toBeNull();
    expect(parsePairLink('WIFI:S:home;T:WPA;P:secret;;')).toBeNull();
    expect(parsePairLink('openinbox://pair?v=1&code=x')).toBeNull();
    expect(parsePairLink('openinbox://pair?v=1&server=http%3A%2F%2Fevil.example&code=x')).toBeNull();
    expect(() => parsePairLink('openinbox://pair?v=2&server=mail.example.com&code=x')).toThrow(/newer OpenInbox/);
  });
});

it('formats the short code as it is typed', () => {
  expect(formatShortCode('abcd')).toBe('ABCD');
  expect(formatShortCode('abcde')).toBe('ABCD-E');
  expect(formatShortCode('ab cd-ef gh ij')).toBe('ABCD-EFGH');
});

describe('claimPairing', () => {
  it('posts the code and the phone’s name, without credentials', async () => {
    const fetchImpl = jest.fn(async () => json(200, { id: 7, secret: 's', expiresAt: 1 }));
    expect(await claimPairing(SERVER, { code: 'c' }, device, fetchImpl)).toEqual({ id: 7, secret: 's', expiresAt: 1 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${SERVER}/api/devices/pair`);
    expect(JSON.parse(String(init.body))).toEqual({ code: 'c', name: 'Pixel 8', platform: 'android' });
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('explains a used or expired code, too many tries, and an OpenInbox too old to pair', async () => {
    const fail = (status: number, code: string) => async () => json(status, { error: { code, message: 'x' } });
    await expect(claimPairing(SERVER, { shortCode: 'AAAA-AAAA' }, device, fail(404, 'pairing_not_found'))).rejects.toThrow(/expired or been used/);
    await expect(claimPairing(SERVER, { shortCode: 'AAAA-AAAA' }, device, fail(429, 'rate_limited'))).rejects.toThrow(/Too many/);
    await expect(claimPairing(SERVER, { code: 'c' }, device, fail(404, 'not_found'))).rejects.toMatchObject({ code: 'pairing_unsupported' });
    await expect(claimPairing(SERVER, { code: 'c' }, device, fail(403, 'csrf'))).rejects.toMatchObject({ code: 'pairing_unsupported' });
    await expect(
      claimPairing(SERVER, { code: 'c' }, device, async () => {
        throw new TypeError('Network request failed');
      }),
    ).rejects.toMatchObject({ code: 'unreachable' });
  });
});

describe('waiting for approval', () => {
  const claim = { id: 7, secret: 's', expiresAt: Date.now() + 60_000 };

  it('asks until the person allows the phone, through a dropped connection', async () => {
    const answers: (() => Response)[] = [
      () => json(200, { status: 'waiting', expiresAt: claim.expiresAt }),
      () => {
        throw new TypeError('Network request failed');
      },
      () => json(200, { status: 'approved', token: 'oik_x', user: { email: 'a@example.com', name: 'A' } }),
    ];
    const fetchImpl = jest.fn(async () => answers.shift()!());
    expect(await waitForApproval(SERVER, claim, { interval: 1, fetchImpl })).toEqual({ status: 'approved', token: 'oik_x', user: { email: 'a@example.com', name: 'A' } });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${SERVER}/api/devices/pair/7`);
    expect(JSON.parse(String(init.body))).toEqual({ secret: 's' });
  });

  it('ends on deny, on expiry, and when the screen is left', async () => {
    expect(await waitForApproval(SERVER, claim, { interval: 1, fetchImpl: async () => json(200, { status: 'denied' }) })).toEqual({ status: 'denied' });
    expect(await collectPairing(SERVER, claim, async () => json(404, { error: { code: 'not_found', message: 'gone' } }))).toEqual({ status: 'expired' });
    const late = { now: () => claim.expiresAt + 1, interval: 1, fetchImpl: async () => json(200, { status: 'waiting', expiresAt: claim.expiresAt }) };
    expect(await waitForApproval(SERVER, claim, late)).toEqual({ status: 'expired' });
    await expect(waitForApproval(SERVER, claim, { signal: { aborted: true } })).rejects.toBeInstanceOf(ApiError);
  });
});
