// The admin API for domains, mail flow and activity: the shapes the server returns (its
// routes/admin.ts and services) and a typed call for each route the phone uses. Routes that
// change credentials (the Cloudflare token, R2 keys, provider keys) stay in the web app.
import type { InboxApi } from './client';

type Admin = Pick<InboxApi, 'admin'>;

// Domains ------------------------------------------------------------------------------------------

export interface DomainSetupStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'error' | 'skipped';
  message?: string;
}

export interface HealthItem {
  key: string;
  label: string;
  status: 'ok' | 'warn' | 'error';
  detail: string;
}

// An address with its own Email Routing rule, so its mail bypasses OpenInbox.
export interface RoutingConflict {
  id?: string;
  address: string;
  action: string;
}

export interface DomainHealth {
  items: HealthItem[];
  conflicts: RoutingConflict[];
  checkedAt: number;
}

export interface DomainInfo {
  id: number;
  name: string;
  zoneId: string;
  status: 'pending' | 'active' | 'error' | 'disabled';
  catchAllMailboxId: number | null;
  providerId: number | null;
  appHostname: string | null;
  // In another Cloudflare account: mail arrives through the relay Worker there. Missing on servers
  // without relays.
  relayed?: boolean;
  logoUpdatedAt: number | null;
  addresses: number;
  health: DomainHealth | null;
  healthCheckedAt: number | null;
  setup: { steps: DomainSetupStep[]; done: boolean };
  createdAt: number;
}

export interface Zone {
  id: string;
  name: string;
  status: string;
  connected: boolean;
  // false when the token can't manage the zone; null when that wasn't checked.
  usable: boolean | null;
  // The Cloudflare account's name, for a zone in another account than the Worker's.
  account?: string | null;
}

export interface ZoneInspection {
  zoneId: string;
  name: string;
  account?: { id: string; name: string } | null;
  relayed?: boolean;
  mx: { host: string; priority?: number }[];
  mxState: 'none' | 'cloudflare' | 'other';
  routing: { enabled: boolean; status: string } | null;
  catchAll: 'openinbox' | 'other' | 'none';
  conflicts: RoutingConflict[];
}

export interface SkippedZone {
  zoneId: string;
  name: string;
  reason: 'mx_elsewhere' | 'no_access' | 'removed';
  detail: string;
}

export interface AutoAddResult {
  added: { id: number; name: string; relayed: boolean }[];
  skipped: SkippedZone[];
  // Zones still to look at: ask again.
  remaining: number;
}

export interface SetupResult {
  status?: DomainInfo['status'];
  steps: DomainSetupStep[];
  done: boolean;
}

// What a sender logo (BIMI) needs; the phone only uses the DMARC part.
export interface SenderLogoStatus {
  logo: { url: string; certificateUrl: string | null; updatedAt: number } | null;
  record: { name: string; expected: string | null; current: string | null };
  dmarc: { record: string | null; enforced: boolean; fix: string | null };
  https: boolean;
}

export interface ProviderSummary {
  id: number;
  type: string;
  name: string;
  status: string;
  isDefault: boolean;
  lastError: string | null;
  domains: { domainId: number; name: string; status: 'pending' | 'verified' | 'failed'; lastError: string | null }[];
}

// Providers without a domain API send for any domain once connected: nothing to verify.
export const NO_DOMAIN_API = ['cloudflare', 'smtp'];

export interface MailboxOption {
  id: number;
  address: string;
  domainId: number;
}

export const listDomains = (api: Admin) => api.admin<DomainInfo[]>('GET', '/domains');
export const listZones = (api: Admin) => api.admin<Zone[]>('GET', '/zones');
export const inspectZone = (api: Admin, zoneId: string) => api.admin<ZoneInspection>('GET', `/zones/${encodeURIComponent(zoneId)}`);
// 409 mx_conflict when the zone receives mail elsewhere and replaceMx is false.
export const addDomain = (api: Admin, zoneId: string, replaceMx: boolean) => api.admin<{ id: number }>('POST', '/domains', { zoneId, replaceMx });
export const skippedZones = (api: Admin) => api.admin<{ skipped: SkippedZone[] }>('GET', '/domains/auto');
export const addNewZones = (api: Admin) => api.admin<AutoAddResult>('POST', '/domains/auto');
// Runs the next setup step (one per call). reset starts the steps over.
export const runSetupStep = (api: Admin, id: number, reset = false) => api.admin<SetupResult>('POST', `/domains/${id}/setup${reset ? '?reset=1' : ''}`);
export const checkDomain = (api: Admin, id: number) => api.admin<DomainHealth>('POST', `/domains/${id}/check`);
// Runs every setup step again and re-syncs the sending DNS records.
export const repairDomain = (api: Admin, id: number) => api.admin<SetupResult & { health: DomainHealth | null }>('POST', `/domains/${id}/repair`);
export const updateDomain = (api: Admin, id: number, patch: { catchAllMailboxId?: number | null; providerId?: number | null }) => api.admin<{ ok: true }>('PATCH', `/domains/${id}`, patch);
// Turns off an address's own Email Routing rule, so its mail comes to OpenInbox.
export const disableRule = (api: Admin, id: number, address: string) => api.admin<{ ok: true }>('POST', `/domains/${id}/disable-rule`, { address });
export const senderLogo = (api: Admin, id: number) => api.admin<SenderLogoStatus>('GET', `/domains/${id}/logo`);
export const enforceDmarc = (api: Admin, id: number) => api.admin<{ record: string | null; enforced: boolean }>('POST', `/domains/${id}/dmarc/enforce`);
export const attachAppDomain = (api: Admin, id: number, subdomain: string) => api.admin<{ hostname: string; url: string }>('POST', `/domains/${id}/app-domain`, { subdomain });
// 409 while the domain still has inboxes.
export const deleteDomain = (api: Admin, id: number) => api.admin<{ ok: true }>('DELETE', `/domains/${id}`);
export const listProviders = (api: Admin) => api.admin<ProviderSummary[]>('GET', '/providers');
export const listMailboxes = (api: Admin) => api.admin<MailboxOption[]>('GET', '/mailboxes');

// A step reports "running" while Cloudflare finishes turning on Email Routing, which can take a
// minute or two. Ask again every 5 seconds, for about 2 minutes, as the web app does.
const POLL_MS = 5000;
const POLLS = 28;

export interface SetupOutcome {
  done: boolean;
  error?: string;
  step?: string;
  // The screen went away before setup finished.
  cancelled?: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Runs a domain's setup steps one request at a time, until they are done or one fails.
export async function runDomainSetup(
  api: Admin,
  domainId: number,
  onSteps: (steps: DomainSetupStep[]) => void,
  opts: { reset?: boolean; cancelled?: () => boolean; wait?: (ms: number) => Promise<void> } = {},
): Promise<SetupOutcome> {
  const wait = opts.wait ?? sleep;
  let waiting: DomainSetupStep | undefined;
  for (let i = 0; i < POLLS; i++) {
    if (opts.cancelled?.()) return { done: false, cancelled: true };
    const r = await runSetupStep(api, domainId, i === 0 && !!opts.reset);
    onSteps(r.steps);
    if (r.done) return { done: true };
    const failed = r.steps.find((s) => s.status === 'error');
    if (failed) return { done: false, error: failed.message ?? 'A step failed.', step: failed.label };
    waiting = r.steps.find((s) => s.status === 'running');
    if (waiting) await wait(POLL_MS);
  }
  return waiting ? { done: false, error: 'Cloudflare still has not finished turning on Email Routing. It can take a few minutes: retry shortly.', step: waiting.label } : { done: false };
}

export interface AutoRow {
  id: number;
  name: string;
  relayed: boolean;
  state: 'waiting' | 'working' | 'done' | 'error';
  detail?: string;
}

export interface AutoProgress {
  phase: 'finding' | 'setting-up' | 'finished';
  rows: AutoRow[];
  skipped: SkippedZone[];
  error?: string;
}

// Adds every domain the Cloudflare token can reach and sets each one up in turn, as the web app's
// "Set them all up". The server adds a few zones per call, so it is asked until none are left.
// Domains added earlier and left half-way are finished too.
export async function autoAddDomains(
  api: Admin,
  onProgress: (p: AutoProgress) => void,
  opts: { cancelled?: () => boolean; wait?: (ms: number) => Promise<void> } = {},
): Promise<AutoProgress> {
  const progress: AutoProgress = { phase: 'finding', rows: [], skipped: [] };
  const report = () => onProgress({ ...progress, rows: progress.rows.map((r) => ({ ...r })) });
  const message = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong.');
  report();
  try {
    for (const d of await listDomains(api)) {
      if (d.status === 'pending' && !d.setup.done) progress.rows.push({ id: d.id, name: d.name, relayed: !!d.relayed, state: 'waiting' });
    }
    for (let i = 0; i < 20; i++) {
      if (opts.cancelled?.()) return progress;
      const r = await addNewZones(api);
      for (const a of r.added) progress.rows.push({ ...a, state: 'waiting' });
      progress.skipped = r.skipped;
      report();
      if (!r.remaining) break;
    }
  } catch (e) {
    progress.error = message(e);
  }
  progress.phase = 'setting-up';
  report();
  for (const row of progress.rows) {
    if (opts.cancelled?.()) return progress;
    row.state = 'working';
    report();
    try {
      const r = await runDomainSetup(api, row.id, () => undefined, opts);
      if (r.cancelled) return progress;
      row.state = r.done ? 'done' : 'error';
      row.detail = r.done ? undefined : r.error ? `${r.step ? `${r.step}: ` : ''}${r.error}` : 'Not finished.';
    } catch (e) {
      row.state = 'error';
      row.detail = message(e);
    }
    report();
  }
  progress.phase = 'finished';
  report();
  return progress;
}

// Mail flow ----------------------------------------------------------------------------------------

// A send that failed, or received mail OpenInbox couldn't read.
export interface Failure {
  id: number;
  threadId: number;
  mailbox: string;
  kind: 'failed' | 'unparsed';
  subject: string;
  from: string;
  to: { name?: string; address: string }[];
  error: string | null;
  attempts: number;
  // When the next automatic attempt is due.
  retryAt: number | null;
  at: number;
}

export interface Suppression {
  address: string;
  reason: string;
  detail: string | null;
  created_at: number;
}

export interface BlockedSender {
  id: number;
  mailbox_id: number | null;
  pattern: string;
  created_at: number;
  // The inbox the block is for; null for every inbox.
  address: string | null;
}

export type InboundStatus = 'delivered' | 'spam' | 'duplicate' | 'rejected' | 'unparsed' | 'error';

export interface InboundEntry {
  id: number;
  at: number;
  from: string;
  to: string;
  subject: string;
  size: number;
  status: InboundStatus;
  reason: string | null;
}

export interface Traffic {
  received: number;
  sent: number;
  spam: number;
  rejected: number;
}

// The part of GET /overview the mail flow screen shows. The admin home reads the same query.
export interface OverviewStats {
  stats: { today: Traffic; week: Traffic; month?: Traffic };
  problems?: { unparsed: number; failed: number; scheduled: number };
}

// The server returns at most this many log entries per page.
export const LOG_PAGE = 100;

export const listFailures = (api: Admin) => api.admin<Failure[]>('GET', '/failures');
export const retryFailure = (api: Admin, id: number) => api.admin<{ status: string; error?: string }>('POST', `/failures/${id}/retry`);
export const listSuppressions = (api: Admin) => api.admin<Suppression[]>('GET', '/suppressions');
export const removeSuppression = (api: Admin, address: string) => api.admin<{ ok: true }>('DELETE', `/suppressions/${encodeURIComponent(address)}`);
export const listBlocked = (api: Admin) => api.admin<BlockedSender[]>('GET', '/blocked');
export const blockSender = (api: Admin, pattern: string, mailboxId: number | null = null) => api.admin<{ ok: true }>('POST', '/blocked', { pattern, mailboxId });
export const unblockSender = (api: Admin, id: number) => api.admin<{ ok: true }>('DELETE', `/blocked/${id}`);
export const overviewStats = (api: Admin) => api.admin<OverviewStats>('GET', '/overview');

export function inboundLog(api: Admin, p: { status?: InboundStatus | null; before?: number | null } = {}) {
  const q = new URLSearchParams();
  if (p.status) q.set('status', p.status);
  if (p.before) q.set('before', String(p.before));
  const qs = q.toString();
  return api.admin<InboundEntry[]>('GET', `/mailflow${qs ? `?${qs}` : ''}`);
}

// Activity -----------------------------------------------------------------------------------------

export interface AuditEntry {
  id: number;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  at: number;
  // The person's name or email; null for the system.
  by: string | null;
}

// Newest first; before (milliseconds) pages back.
export const auditLog = (api: Admin, before?: number | null) => api.admin<AuditEntry[]>('GET', `/audit${before ? `?before=${before}` : ''}`);

// Both logs page by time: the next page starts before the last entry of a full page.
export function nextBefore<T extends { at: number }>(page: T[]): number | undefined {
  return page.length >= LOG_PAGE ? page[page.length - 1].at : undefined;
}
