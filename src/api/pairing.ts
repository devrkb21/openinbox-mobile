// Connecting this phone to an OpenInbox server with the QR code (or the short code under it) that
// OpenInbox shows in Settings → Devices → Connect a phone. The password never goes into the app.
// The server's side is services/devices.ts in OpenInbox; docs/connecting.md describes the flow.
//
//   1. OpenInbox shows a QR code: openinbox://pair?v=1&server=…&code=…
//   2. The app claims it (POST /api/devices/pair) and gets a secret to ask with.
//   3. The person clicks Allow in OpenInbox.
//   4. The app collects a key of its own (POST /api/devices/pair/:id), once.
import { ApiError, globalFetch, normalizeServer, readError, type Fetch } from './client';

export interface PairLink {
  server: string;
  code: string;
}

export interface Claim {
  id: number;
  secret: string;
  expiresAt: number;
}

export type Collected =
  | { status: 'waiting'; expiresAt: number }
  | { status: 'approved'; token: string; user: { email: string; name: string } }
  | { status: 'denied' }
  | { status: 'expired' };

export type Outcome = Exclude<Collected, { status: 'waiting' }>;

export interface ThisDevice {
  name: string;
  platform: 'android' | 'ios' | 'web' | 'other';
}

const PAIR_LINK = /^openinbox:\/\/pair\/?\?(.*)$/i;

// The text of a scanned QR code → where to connect. Null when it isn't an OpenInbox code.
export function parsePairLink(text: string): PairLink | null {
  const m = PAIR_LINK.exec(text.trim());
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  if (q.get('v') !== '1') throw new ApiError(0, 'unsupported_code', 'This code is from a newer OpenInbox. Update the app and scan it again.');
  const server = q.get('server');
  const code = q.get('code');
  if (!server || !code) return null;
  try {
    return { server: normalizeServer(server), code };
  } catch {
    return null;
  }
}

// "abcd efgh" → "ABCD-EFGH", as OpenInbox shows it. The server accepts either.
export function formatShortCode(input: string): string {
  const c = input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

async function post<T>(server: string, path: string, body: unknown, fetchImpl: Fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(`${server}${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'unreachable', `Can't reach ${server}. Check the address and your connection.`);
  }
  if (!res.ok) throw await readError(res);
  return (await res.json()) as T;
}

// An OpenInbox from before QR pairing answers "no such route", or turns the request away as
// cross-site because the route isn't exempt there.
const tooOld = (e: ApiError) => (e.status === 404 && e.code === 'not_found') || (e.status === 403 && e.code === 'csrf');

export async function claimPairing(server: string, input: { code: string } | { shortCode: string }, device: ThisDevice, fetchImpl: Fetch = globalFetch): Promise<Claim> {
  try {
    return await post<Claim>(server, '/api/devices/pair', { ...input, name: device.name, platform: device.platform }, fetchImpl);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (tooOld(e)) throw new ApiError(e.status, 'pairing_unsupported', "This OpenInbox can't connect phones by code yet. Update it, or connect with an API key.");
    if (e.status === 404) throw new ApiError(404, e.code, "That code didn't work. It may have expired or been used already. Get a new one in OpenInbox and try again.");
    if (e.status === 429) throw new ApiError(429, e.code, 'Too many wrong codes. Wait a few minutes and try again.', e.retryAfter);
    throw e;
  }
}

// Asks once whether the person has decided. A pairing the server no longer knows has expired.
export async function collectPairing(server: string, claim: Claim, fetchImpl: Fetch = globalFetch): Promise<Collected> {
  try {
    return await post<Collected>(server, `/api/devices/pair/${claim.id}`, { secret: claim.secret }, fetchImpl);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { status: 'expired' };
    throw e;
  }
}

// Asks every couple of seconds until the person allows or denies the phone, or the code expires.
// A dropped connection doesn't end it; leaving the screen (signal) does.
export async function waitForApproval(
  server: string,
  claim: Claim,
  opts: { signal?: { readonly aborted: boolean }; interval?: number; fetchImpl?: Fetch; now?: () => number } = {},
): Promise<Outcome> {
  const interval = opts.interval ?? 2000;
  const now = opts.now ?? Date.now;
  let expiresAt = claim.expiresAt;
  for (;;) {
    if (opts.signal?.aborted) throw new ApiError(0, 'cancelled', 'Cancelled.');
    let r: Collected;
    try {
      r = await collectPairing(server, claim, opts.fetchImpl);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0)) throw e;
      r = { status: 'waiting', expiresAt };
    }
    if (r.status !== 'waiting') return r;
    expiresAt = r.expiresAt;
    if (now() > expiresAt) return { status: 'expired' };
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}
