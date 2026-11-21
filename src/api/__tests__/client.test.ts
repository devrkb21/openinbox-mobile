import { ApiError, checkServer, InboxApi, normalizeServer } from '../client';

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: Response[]) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error('no more responses');
    return next;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

describe('normalizeServer', () => {
  it('turns what people type into an origin', () => {
    expect(normalizeServer('mail.example.com')).toBe('https://mail.example.com');
    expect(normalizeServer('  https://mail.example.com/mail/inbox?x=1 ')).toBe('https://mail.example.com');
    expect(normalizeServer('HTTPS://Mail.Example.com:8443/')).toBe('https://mail.example.com:8443');
  });

  it('allows plain HTTP only for a server on this machine or the emulator host', () => {
    expect(normalizeServer('http://localhost:8787')).toBe('http://localhost:8787');
    expect(normalizeServer('http://10.0.2.2:8787')).toBe('http://10.0.2.2:8787');
    expect(() => normalizeServer('http://mail.example.com')).toThrow('HTTPS');
    expect(() => normalizeServer('')).toThrow(ApiError);
    expect(() => normalizeServer('ftp://mail.example.com')).toThrow(ApiError);
  });
});

describe('checkServer', () => {
  it('accepts an OpenInbox health answer and refuses anything else', async () => {
    const ok = fakeFetch([json({ ok: true, version: '1.0.0' })]);
    await expect(checkServer('https://mail.example.com', ok.fn)).resolves.toEqual({ version: '1.0.0' });
    expect(ok.calls[0].url).toBe('https://mail.example.com/api/health');

    const other = fakeFetch([new Response('<html>', { status: 200 })]);
    await expect(checkServer('https://example.com', other.fn)).rejects.toMatchObject({ code: 'not_openinbox' });

    const down = { fn: (async () => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch };
    await expect(checkServer('https://example.com', down.fn)).rejects.toMatchObject({ code: 'unreachable' });
  });
});

describe('InboxApi', () => {
  it('sends the token and builds the queries', async () => {
    const f = fakeFetch([json({ threads: [], nextCursor: null }), json({ threads: [] }), json({ ok: true, count: 1 })]);
    const api = new InboxApi('https://mail.example.com', 'oik_secret', f.fn);
    await api.threads({ view: 'starred', mailbox: 3, cursor: 'abc' });
    await api.search('from:ann invoice');
    await api.act([7, 8], 'archive');

    expect(f.calls[0].url).toBe('https://mail.example.com/api/v1/threads?view=starred&mailbox=3&limit=30&cursor=abc');
    expect((f.calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer oik_secret');
    expect(f.calls[1].url).toBe('https://mail.example.com/api/v1/search?q=from%3Aann+invoice&mailbox=all&limit=50');
    expect(f.calls[2].init.method).toBe('POST');
    expect(JSON.parse(String(f.calls[2].init.body))).toEqual({ threadIds: [7, 8], action: 'archive' });
  });

  it('calls the global fetch as a plain function, as browsers require', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return Promise.resolve(json({ user: { id: 1, email: 'a@x.test', name: 'A' }, key: { id: 2, scopes: ['read'], mailboxIds: null } }));
    } as unknown as typeof fetch;
    try {
      await expect(new InboxApi('https://mail.example.com', 'oik_x').me()).resolves.toMatchObject({ user: { id: 1 } });
    } finally {
      globalThis.fetch = original;
    }
  });

  it('sends with an idempotency key', async () => {
    const f = fakeFetch([json({ id: 1, threadId: 2, status: 'sent', error: null }, 201)]);
    const api = new InboxApi('https://mail.example.com', 'oik_secret', f.fn);
    const r = await api.send({ from: 'me@example.com', to: ['ann@example.net'], subject: 'Hi', text: 'Hello' }, 'key-1');
    expect(r.status).toBe('sent');
    expect((f.calls[0].init.headers as Record<string, string>)['Idempotency-Key']).toBe('key-1');
  });

  it("turns the server's errors into ApiError, with Retry-After", async () => {
    const f = fakeFetch([
      json({ error: { code: 'unauthorized', message: 'Unknown key.' } }, 401),
      json({ error: { code: 'rate_limited', message: 'Slow down.' } }, 429, { 'Retry-After': '12' }),
      new Response('oops', { status: 500 }),
    ]);
    const api = new InboxApi('https://mail.example.com', 'oik_bad', f.fn);
    await expect(api.me()).rejects.toMatchObject({ status: 401, code: 'unauthorized', message: 'Unknown key.' });
    await expect(api.mailboxes()).rejects.toMatchObject({ status: 429, retryAfter: 12 });
    await expect(api.thread(1)).rejects.toMatchObject({ status: 500, code: 'http_500' });
  });

  it("disconnects the phone's own key", async () => {
    const f = fakeFetch([json({ ok: true })]);
    await new InboxApi('https://mail.example.com', 'oik_phone', f.fn).disconnectDevice();
    expect(f.calls[0].url).toBe('https://mail.example.com/api/v1/device/disconnect');
    expect(f.calls[0].init.method).toBe('POST');
    expect((f.calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer oik_phone');
  });

  it('reports a key the server no longer accepts, and only that', async () => {
    const f = fakeFetch([json({ error: { code: 'forbidden', message: 'No send scope.' } }, 403), json({ error: { code: 'unauthorized', message: 'Unknown key.' } }, 401)]);
    const revoked = jest.fn();
    const api = new InboxApi('https://mail.example.com', 'oik_gone', f.fn, revoked);
    await expect(api.mailboxes()).rejects.toMatchObject({ status: 403 });
    expect(revoked).not.toHaveBeenCalled();
    await expect(api.mailboxes()).rejects.toMatchObject({ status: 401 });
    expect(revoked).toHaveBeenCalledTimes(1);
  });
});
