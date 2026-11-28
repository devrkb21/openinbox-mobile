import { ApiError, type InboxApi } from '@/api/client';
import { autoAddDomains, inboundLog, nextBefore, runDomainSetup, type DomainInfo, type DomainSetupStep, type Failure, type ProviderSummary, type Zone } from '@/api/admin-system';
import {
  actionPhrase,
  actionTone,
  activityLine,
  blockPatternError,
  dayLabel,
  detailLines,
  domainState,
  errorText,
  failureLine,
  groupByDay,
  sendingState,
  stepStates,
  timeAgo,
  waitingZones,
  zoneNote,
} from '../admin-system';

// An admin API that answers from a function, recording each call.
function fakeApi(answer: (method: string, path: string, body?: unknown) => unknown) {
  const calls: string[] = [];
  const api = {
    admin: async (method: string, path: string, body?: unknown) => {
      calls.push(`${method} ${path}`);
      const r = answer(method, path, body);
      if (r instanceof Error) throw r;
      return r;
    },
  } as unknown as InboxApi;
  return { api, calls };
}

const step = (id: string, status: DomainSetupStep['status'], message?: string): DomainSetupStep => ({ id, label: `Step ${id}`, status, message });

function domain(over: Partial<DomainInfo> = {}): DomainInfo {
  return {
    id: 1,
    name: 'example.com',
    zoneId: 'z1',
    status: 'active',
    catchAllMailboxId: null,
    providerId: null,
    appHostname: null,
    relayed: false,
    logoUpdatedAt: null,
    addresses: 2,
    health: { items: [{ key: 'mx', label: 'MX records', status: 'ok', detail: '' }], conflicts: [], checkedAt: 0 },
    healthCheckedAt: 0,
    setup: { steps: [step('routing', 'done'), step('verify', 'done')], done: true },
    createdAt: 0,
    ...over,
  };
}

describe('dates', () => {
  const now = new Date(2026, 10, 21, 15, 0).getTime();

  it('says how long ago, or how long until', () => {
    expect(timeAgo(now - 10_000, now)).toBe('just now');
    expect(timeAgo(now - 60_000, now)).toBe('1 minute ago');
    expect(timeAgo(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3 hours ago');
    expect(timeAgo(now + 2 * 86_400_000, now)).toBe('in 2 days');
    expect(timeAgo(new Date(2025, 0, 9).getTime(), now)).toBe('9 Jan 2025');
  });

  it('names days and groups entries by them, newest first', () => {
    const today = new Date(now);
    expect(dayLabel(new Date(2026, 10, 21, 9).getTime(), today)).toBe('Today');
    expect(dayLabel(new Date(2026, 10, 20, 23).getTime(), today)).toBe('Yesterday');
    expect(dayLabel(new Date(2026, 10, 16).getTime(), today)).toBe('Monday, 16 Nov');
    expect(dayLabel(new Date(2025, 11, 31).getTime(), today)).toBe('Wednesday, 31 Dec 2025');
    const entries = [new Date(2026, 10, 21, 14), new Date(2026, 10, 21, 8), new Date(2026, 10, 20, 22), new Date(2026, 10, 16)].map((d, id) => ({ id, at: d.getTime() }));
    expect(groupByDay(entries, today).map((g) => [g.day, g.items.map((x) => x.id)])).toEqual([
      ['Today', [0, 1]],
      ['Yesterday', [2]],
      ['Monday, 16 Nov', [3]],
    ]);
  });
});

describe('domains', () => {
  it('tells a set-up domain from one needing attention or still being set up', () => {
    expect(domainState(domain())).toMatchObject({ label: 'Set up', tone: 'good', attention: false, problem: null });

    const warned = domain({ health: { items: [{ key: 'dmarc', label: 'DMARC', status: 'warn', detail: '' }, { key: 'spf', label: 'SPF', status: 'warn', detail: '' }], conflicts: [], checkedAt: 0 } });
    expect(domainState(warned)).toMatchObject({ label: 'Needs attention', tone: 'warn', attention: true, problem: '2 issues: DMARC, SPF' });

    const failed = domain({ status: 'error', setup: { steps: [step('routing', 'done'), step('catchall', 'error', 'Cloudflare refused this.')], done: false } });
    expect(domainState(failed)).toMatchObject({ label: 'Needs attention', tone: 'bad', attention: true, problem: 'Step catchall: Cloudflare refused this.' });

    const pending = domain({ status: 'pending', health: null, setup: { steps: [step('routing', 'done'), step('verify', 'pending')], done: false } });
    expect(domainState(pending)).toMatchObject({ label: 'In progress', tone: 'warn', attention: false });

    expect(domainState(domain({ status: 'disabled' }))).toMatchObject({ label: 'Disabled', tone: 'neutral' });
  });

  it('works out sending from the providers', () => {
    const provider = (type: string, domains: ProviderSummary['domains']): ProviderSummary => ({ id: 1, type, name: type, status: 'connected', isDefault: true, lastError: null, domains });
    expect(sendingState(1, undefined)).toBeNull();
    expect(sendingState(1, [])).toBe('off');
    expect(sendingState(1, [provider('resend', [{ domainId: 1, name: 'example.com', status: 'pending', lastError: null }])])).toBe('pending');
    expect(sendingState(1, [provider('resend', [{ domainId: 1, name: 'example.com', status: 'verified', lastError: null }])])).toBe('ok');
    expect(sendingState(1, [provider('resend', [{ domainId: 2, name: 'other.com', status: 'verified', lastError: null }])])).toBe('off');
    // SMTP and Cloudflare send for any domain.
    expect(sendingState(1, [provider('smtp', [])])).toBe('ok');
  });

  it('marks the step being worked on while setup runs', () => {
    const steps = [step('a', 'done'), step('b', 'skipped'), step('c', 'pending'), step('d', 'pending')];
    expect(stepStates(steps, false)).toEqual(['done', 'done', 'waiting', 'waiting']);
    expect(stepStates(steps, true)).toEqual(['done', 'done', 'running', 'waiting']);
    expect(stepStates([step('a', 'error'), step('b', 'running')], false)).toEqual(['error', 'running']);
  });

  it('lists zones still to set up, and describes them', () => {
    const zone = (id: string, over: Partial<Zone> = {}): Zone => ({ id, name: `${id}.com`, status: 'active', connected: false, usable: true, account: null, ...over });
    const zones = [zone('a'), zone('b', { connected: true }), zone('c', { usable: false }), zone('d', { status: 'pending' }), zone('e'), zone('f', { usable: null })];
    expect(waitingZones(zones, [{ zoneId: 'e', name: 'e.com', reason: 'removed', detail: '' }]).map((z) => z.id)).toEqual(['a', 'f']);
    expect(waitingZones(undefined, undefined)).toEqual([]);

    expect(zoneNote(zone('b', { connected: true }), false, undefined, false)).toBe('Already set up');
    expect(zoneNote(zone('c', { usable: false }), true, undefined, false)).toMatch(/can't manage/);
    expect(zoneNote(zone('a'), false, undefined, false)).toBe('');
    expect(zoneNote(zone('a'), true, undefined, true)).toBe('Checking mail records…');
    const inspection = { zoneId: 'a', name: 'a.com', mx: [{ host: 'mx.other.net', priority: 10 }], mxState: 'other' as const, routing: null, catchAll: 'none' as const, conflicts: [] };
    expect(zoneNote(zone('a'), true, inspection, false)).toBe('MX points to mx.other.net');
    expect(zoneNote(zone('a'), true, { ...inspection, mx: [], mxState: 'none' }, false)).toBe('This domain does not receive mail yet.');
  });
});

describe('domain setup', () => {
  const noWait = () => Promise.resolve();

  it('runs one step per request until done', async () => {
    let n = 0;
    const { api, calls } = fakeApi(() => {
      n++;
      return { steps: [step('a', 'done'), step('b', n > 1 ? 'done' : 'pending')], done: n > 1 };
    });
    const seen: DomainSetupStep[][] = [];
    await expect(runDomainSetup(api, 7, (s) => seen.push(s), { reset: true, wait: noWait })).resolves.toEqual({ done: true });
    expect(calls).toEqual(['POST /domains/7/setup?reset=1', 'POST /domains/7/setup']);
    expect(seen).toHaveLength(2);
  });

  it('stops at a failed step', async () => {
    const { api } = fakeApi(() => ({ steps: [step('a', 'done'), step('b', 'error', 'No access.')], done: false }));
    await expect(runDomainSetup(api, 7, () => undefined, { wait: noWait })).resolves.toEqual({ done: false, error: 'No access.', step: 'Step b' });
  });

  it('waits while Cloudflare finishes, then gives up', async () => {
    const waits: number[] = [];
    const { api, calls } = fakeApi(() => ({ steps: [step('a', 'running')], done: false }));
    const r = await runDomainSetup(api, 7, () => undefined, { wait: async (ms) => void waits.push(ms) });
    expect(r).toMatchObject({ done: false, step: 'Step a' });
    expect(r.error).toMatch(/still has not finished/);
    expect(calls).toHaveLength(28);
    expect(waits.every((ms) => ms === 5000)).toBe(true);
  });

  it('stops when the screen goes away', async () => {
    const { api, calls } = fakeApi(() => ({ steps: [step('a', 'running')], done: false }));
    let gone = false;
    const r = await runDomainSetup(api, 7, () => undefined, { cancelled: () => gone, wait: async () => void (gone = true) });
    expect(r).toEqual({ done: false, cancelled: true });
    expect(calls).toHaveLength(1);
  });

  it('adds every new zone and sets each one up', async () => {
    let autoCalls = 0;
    const { api, calls } = fakeApi((method, path) => {
      if (path === '/domains') return [domain({ id: 1, name: 'left.com', status: 'pending', setup: { steps: [], done: false } }), domain({ id: 2 })];
      if (path === '/domains/auto') {
        autoCalls++;
        return autoCalls === 1
          ? { added: [{ id: 3, name: 'new.com', relayed: true }], skipped: [], remaining: 1 }
          : { added: [], skipped: [{ zoneId: 'z9', name: 'mx.com', reason: 'mx_elsewhere', detail: 'It receives mail at mx.other.net.' }], remaining: 0 };
      }
      if (path === '/domains/1/setup') return { steps: [step('a', 'done')], done: true };
      if (path === '/domains/3/setup') return { steps: [step('a', 'error', 'Refused.')], done: false };
      throw new Error(`unexpected ${method} ${path}`);
    });
    const phases: string[] = [];
    const r = await autoAddDomains(api, (p) => phases.push(p.phase), { wait: () => Promise.resolve() });
    expect(r.phase).toBe('finished');
    expect(r.rows).toEqual([
      { id: 1, name: 'left.com', relayed: false, state: 'done', detail: undefined },
      { id: 3, name: 'new.com', relayed: true, state: 'error', detail: 'Step a: Refused.' },
    ]);
    expect(r.skipped.map((s) => s.name)).toEqual(['mx.com']);
    expect(calls.filter((c) => c === 'POST /domains/auto')).toHaveLength(2);
    expect(phases[0]).toBe('finding');
    expect(phases[phases.length - 1]).toBe('finished');
  });

  it('still finishes domains already added when adding new ones fails', async () => {
    const { api } = fakeApi((_m, path) => {
      if (path === '/domains') return [domain({ id: 1, status: 'pending', setup: { steps: [], done: false } })];
      if (path === '/domains/auto') return new ApiError(409, 'worker_unknown', 'OpenInbox has not identified its Worker yet.');
      return { steps: [step('a', 'done')], done: true };
    });
    const r = await autoAddDomains(api, () => undefined, { wait: () => Promise.resolve() });
    expect(r.error).toBe('OpenInbox has not identified its Worker yet.');
    expect(r.rows.map((x) => x.state)).toEqual(['done']);
  });
});

describe('mail flow', () => {
  it('asks for the inbound log by outcome and page', async () => {
    const { api, calls } = fakeApi(() => []);
    await inboundLog(api);
    await inboundLog(api, { status: 'spam', before: 1700 });
    expect(calls).toEqual(['GET /mailflow', 'GET /mailflow?status=spam&before=1700']);
  });

  it('pages back only after a full page', () => {
    const page = (n: number) => Array.from({ length: n }, (_, i) => ({ at: 1000 - i }));
    expect(nextBefore(page(100))).toBe(901);
    expect(nextBefore(page(40))).toBeUndefined();
    expect(nextBefore([])).toBeUndefined();
  });

  it('describes a failed send', () => {
    const now = Date.now();
    const f: Failure = { id: 1, threadId: 2, mailbox: 'team@example.com', kind: 'failed', subject: 'Hi', from: 'team@example.com', to: [{ address: 'ann@example.net' }, { address: 'bob@example.org' }], error: 'Rejected', attempts: 2, retryAt: null, at: now - 5 * 60_000 };
    expect(failureLine(f, now)).toBe('To ann@example.net, bob@example.org from team@example.com · 5 minutes ago · 2 attempts');
    expect(failureLine({ ...f, kind: 'unparsed', attempts: 1 }, now)).toBe('Received by team@example.com · 5 minutes ago · 1 attempt');
  });

  it('accepts addresses and @domains to block, nothing else', () => {
    expect(blockPatternError('spammer@example.com')).toBeNull();
    expect(blockPatternError(' @example.com ')).toBeNull();
    expect(blockPatternError('example.com')).toMatch(/starting with @/);
    expect(blockPatternError('@')).not.toBeNull();
    expect(blockPatternError('two words@example.com')).not.toBeNull();
  });
});

describe('activity', () => {
  it('reads each entry as a sentence', () => {
    expect(activityLine({ action: 'domain.added', target: 'example.com', by: 'Maya Chen' })).toEqual({ who: 'Maya Chen', what: 'added a domain', target: 'example.com' });
    expect(activityLine({ action: 'auth.login', target: null, by: null })).toEqual({ who: 'System', what: 'signed in', target: null });
    expect(actionPhrase('something.new_here')).toBe('something new here');
  });

  it('colors additions, removals and security', () => {
    expect(actionTone('user.created')).toBe('good');
    expect(actionTone('domain.removed')).toBe('bad');
    expect(actionTone('forwarding.rule_off')).toBe('bad');
    expect(actionTone('auth.login')).toBe('primary');
    expect(actionTone('settings.updated')).toBe('neutral');
  });

  it('lists details one per line', () => {
    expect(detailLines(null)).toEqual([]);
    expect(detailLines({ name: 'Phone', scopes: ['read', 'send'], empty: null, mfa: true })).toEqual(['name: Phone', 'scopes: read, send', 'mfa: true']);
  });
});

it('turns errors into words', () => {
  expect(errorText(new ApiError(403, 'web_only', 'Do this in OpenInbox on the web.'))).toBe('Do this in OpenInbox on the web.');
  expect(errorText(new Error('Still failing.'))).toBe('Still failing.');
  expect(errorText('nope', 'Fallback.')).toBe('Fallback.');
});
