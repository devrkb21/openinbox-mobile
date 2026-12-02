// A small client for an OpenInbox server's Inbox API. Every request carries the device's token;
// errors come back as ApiError with the server's code and message.
import type { Mailbox, Me, Message, SendInput, SendResult, ThreadAction, ThreadDetail, ThreadPage, ThreadSummary, View } from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    // Seconds to wait, for a 429.
    public retryAfter?: number,
  ) {
    super(message);
  }
}

// Plain HTTP is only for a server on this machine or the Android emulator's host, while developing.
const LOCAL = /^(localhost|127\.0\.0\.1|10\.0\.2\.2|\[::1\])(:\d+)?$/;

// "mail.example.com", "https://mail.example.com/mail/inbox" → "https://mail.example.com".
export function normalizeServer(input: string): string {
  const raw = input.trim();
  if (!raw) throw new ApiError(0, 'no_server', "Enter your OpenInbox server's address.");
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new ApiError(0, 'bad_server', "That doesn't look like a web address.");
  }
  if (url.protocol === 'http:' && !LOCAL.test(url.host)) {
    throw new ApiError(0, 'insecure_server', 'The server must use HTTPS.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ApiError(0, 'bad_server', "That doesn't look like a web address.");
  }
  return `${url.protocol}//${url.host}`;
}

export type Fetch = typeof fetch;

// Browsers refuse fetch called as a method of another object ("Illegal invocation").
export const globalFetch: Fetch = (input, init) => fetch(input, init);

export async function readError(res: Response): Promise<ApiError> {
  let code = `http_${res.status}`;
  let message = `The server answered ${res.status}.`;
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string } };
    if (body.error?.code) code = body.error.code;
    if (body.error?.message) message = body.error.message;
  } catch {
    // not JSON
  }
  const retry = Number(res.headers.get('Retry-After'));
  return new ApiError(res.status, code, message, Number.isFinite(retry) && retry > 0 ? retry : undefined);
}

// Confirms the address is an OpenInbox server, and returns its version.
export async function checkServer(server: string, fetchImpl: Fetch = globalFetch): Promise<{ version: string }> {
  let res: Response;
  try {
    res = await fetchImpl(`${server}/api/health`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError(0, 'unreachable', `Can't reach ${server}. Check the address and your connection.`);
  }
  const body = (await res.json().catch(() => null)) as { ok?: boolean; version?: string } | null;
  if (!res.ok || !body?.ok) throw new ApiError(res.status, 'not_openinbox', `${server} doesn't look like an OpenInbox server.`);
  return { version: body.version ?? 'unknown' };
}

const READ_TIMEOUT = 20_000;
const SEND_TIMEOUT = 90_000;

export class InboxApi {
  constructor(
    readonly server: string,
    private token: string,
    private fetchImpl: Fetch = globalFetch,
    // Called when the server no longer accepts the token: the phone was disconnected in OpenInbox
    // (Settings → Devices) or its API key was deleted.
    private onRevoked?: () => void,
  ) {}

  async request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    let res: Response;
    const fetchImpl = this.fetchImpl;
    // A request that gets no answer is given up, so nothing waits on it forever: a phone that
    // changes network can leave a connection open that never answers. Sending gets longer, for
    // attachments on a slow connection.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), body !== undefined ? SEND_TIMEOUT : READ_TIMEOUT);
    try {
      res = await fetchImpl(`${this.server}/api/v1${path}`, {
        method,
        signal: abort.signal,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.token}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401) this.onRevoked?.();
      if (!res.ok) throw await readError(res);
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(0, 'unreachable', abort.signal.aborted ? `${this.server} took too long to answer.` : `Can't reach ${this.server}.`);
    } finally {
      clearTimeout(timer);
    }
  }

  me() {
    return this.request<Me>('GET', '/me');
  }

  // The admin API: the web app's /api/admin, for a phone allowed to manage the server. Paths are
  // those of the web app's admin pages, e.g. admin('GET', '/users').
  admin<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown) {
    return this.request<T>(method, `/admin${path}`, body);
  }

  // Registers this phone for new-mail alerts, or stops them with null. 409 for an API key made by
  // hand; 404 on a server without alerts for phones.
  setPushToken(token: string | null) {
    return this.request<{ ok: true; enabled: boolean }>('POST', '/device/push', { token });
  }

  // Deletes this phone's own key on the server, so it leaves Settings → Devices. 409 for an API
  // key made by hand, which stays the user's to delete.
  disconnectDevice() {
    return this.request<{ ok: true }>('POST', '/device/disconnect');
  }

  async mailboxes(): Promise<Mailbox[]> {
    return (await this.request<{ mailboxes: Mailbox[] }>('GET', '/mailboxes')).mailboxes;
  }

  threads(p: { view: View; mailbox?: number | 'all'; cursor?: string | null; limit?: number }) {
    const q = new URLSearchParams({ view: p.view, mailbox: String(p.mailbox ?? 'all'), limit: String(p.limit ?? 30) });
    if (p.cursor) q.set('cursor', p.cursor);
    return this.request<ThreadPage>('GET', `/threads?${q}`);
  }

  thread(id: number) {
    return this.request<ThreadDetail>('GET', `/threads/${id}`);
  }

  message(id: number) {
    return this.request<Message>('GET', `/messages/${id}`);
  }

  async search(q: string, mailbox: number | 'all' = 'all'): Promise<ThreadSummary[]> {
    const params = new URLSearchParams({ q, mailbox: String(mailbox), limit: '50' });
    return (await this.request<{ threads: ThreadSummary[] }>('GET', `/search?${params}`)).threads;
  }

  // `until` (milliseconds) is for snooze.
  act(threadIds: number[], action: ThreadAction, until?: number) {
    return this.request<{ ok: true; count: number }>('POST', '/threads/actions', { threadIds, action, ...(until ? { until } : {}) });
  }

  // The same action on every conversation in a view ("select all", "empty Trash"). The server
  // works in batches; this asks until it has done them all, and returns how many it changed.
  // 404 on a server without it.
  async actOnView(p: { view: View; mailbox?: number | 'all'; action: ThreadAction; until?: number }): Promise<number> {
    let cursor: string | null = null;
    let count = 0;
    do {
      const r: { count: number; nextCursor: string | null } = await this.request('POST', '/threads/actions/view', {
        view: p.view,
        mailbox: p.mailbox ?? 'all',
        action: p.action,
        ...(p.until ? { until: p.until } : {}),
        ...(cursor ? { cursor } : {}),
      });
      count += r.count;
      cursor = r.nextCursor;
    } while (cursor);
    return count;
  }

  // Where an attachment downloads from, and the header that authorizes it: for downloading to a
  // file on the phone (expo-file-system) rather than into memory.
  attachmentRequest(id: number): { url: string; headers: Record<string, string> } {
    return { url: `${this.server}/api/v1/attachments/${id}`, headers: { Authorization: `Bearer ${this.token}` } };
  }

  // An attachment's bytes, in memory: for the web build, and for forwarding.
  async attachmentBytes(id: number): Promise<ArrayBuffer> {
    const { url, headers } = this.attachmentRequest(id);
    let res: Response;
    // Called through a local: browsers refuse fetch called as a method of another object.
    const fetchImpl = this.fetchImpl;
    try {
      res = await fetchImpl(url, { headers });
    } catch {
      throw new ApiError(0, 'unreachable', `Can't reach ${this.server}.`);
    }
    if (res.status === 401) this.onRevoked?.();
    if (!res.ok) throw await readError(res);
    return res.arrayBuffer();
  }

  // The Idempotency-Key makes a retried send safe: the server returns the first message.
  send(input: SendInput, idempotencyKey: string) {
    return this.request<SendResult>('POST', '/messages', input, { 'Idempotency-Key': idempotencyKey });
  }
}
