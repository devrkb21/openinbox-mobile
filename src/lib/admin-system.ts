// What the domains, mail flow and activity screens show, worked out from what the admin API
// returns. The wording follows the OpenInbox web app's admin pages.
import { ApiError } from '@/api/client';
import { NO_DOMAIN_API, type AuditEntry, type DomainInfo, type DomainSetupStep, type Failure, type HealthItem, type InboundStatus, type ProviderSummary, type SkippedZone, type Zone, type ZoneInspection } from '@/api/admin-system';

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'primary';

export function errorText(e: unknown, fallback = 'Something went wrong.'): string {
  if (e instanceof ApiError || (e instanceof Error && e.message)) return e.message;
  return fallback;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// "just now", "5 minutes ago", "in 2 hours", then the date. Written out because not every phone's
// JavaScript engine has Intl.RelativeTimeFormat.
export function timeAgo(ms: number, now = Date.now()): string {
  const diff = ms - now;
  const abs = Math.abs(diff);
  if (abs < 45_000) return 'just now';
  const [n, unit] = abs < HOUR ? [Math.round(abs / MINUTE), 'minute'] : abs < DAY ? [Math.round(abs / HOUR), 'hour'] : abs < 30 * DAY ? [Math.round(abs / DAY), 'day'] : [0, ''];
  if (!unit) {
    const d = new Date(ms);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  const amount = plural(n, unit);
  return diff < 0 ? `${amount} ago` : `in ${amount}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function clock(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// "Today", "Yesterday", "Monday, 3 Nov", and the year for earlier years.
export function dayLabel(ms: number, now = new Date()): string {
  const d = new Date(ms);
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  const label = `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? label : `${label} ${d.getFullYear()}`;
}

// Entries newest first, in runs of the same day.
export function groupByDay<T extends { at: number }>(items: T[], now = new Date()): { day: string; items: T[] }[] {
  const days: { day: string; items: T[] }[] = [];
  for (const item of items) {
    const day = dayLabel(item.at, now);
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

// Domains ------------------------------------------------------------------------------------------

export function receivingLabel(status: DomainInfo['status']): string {
  return status === 'active' ? 'Receiving mail' : status === 'error' ? 'Not receiving' : status === 'disabled' ? 'Disabled' : 'Receiving pending';
}

export type SendState = 'ok' | 'pending' | 'off';

// Sending is verified per provider: the domain sends once any provider has verified it, or once a
// provider without a domain API (Cloudflare, SMTP) is connected. null while the providers are
// unknown.
export function sendingState(domainId: number, providers: ProviderSummary[] | undefined): SendState | null {
  if (!providers) return null;
  const sending = providers.flatMap((p) => p.domains.filter((x) => x.domainId === domainId));
  if (sending.some((x) => x.status === 'verified')) return 'ok';
  if (sending.some((x) => x.status === 'pending')) return 'pending';
  return providers.some((p) => NO_DOMAIN_API.includes(p.type)) ? 'ok' : 'off';
}

export function sendingLabel(state: SendState): string {
  return state === 'ok' ? 'Sending' : state === 'pending' ? 'Sending pending' : 'Not sending';
}

export function healthIssues(d: Pick<DomainInfo, 'health'>): { issues: HealthItem[]; errors: HealthItem[] } {
  const issues = d.health?.items.filter((h) => h.status !== 'ok') ?? [];
  return { issues, errors: issues.filter((h) => h.status === 'error') };
}

export interface DomainState {
  // Set up, Needs attention, In progress or Disabled.
  label: string;
  tone: Tone;
  // What's wrong, in a line: the failed setup step, or the health checks that didn't pass.
  problem: string | null;
  attention: boolean;
}

export function domainState(d: Pick<DomainInfo, 'status' | 'setup' | 'health'>): DomainState {
  const { issues, errors } = healthIssues(d);
  const failed = d.setup.steps.find((s) => s.status === 'error');
  const problem = failed
    ? `${failed.label}: ${failed.message ?? 'failed.'}`
    : issues.length
      ? `${plural(issues.length, 'issue')}: ${issues.map((i) => i.label).join(', ')}`
      : null;
  if (d.status === 'disabled') return { label: 'Disabled', tone: 'neutral', problem, attention: false };
  if (d.status === 'error' || errors.length) return { label: 'Needs attention', tone: 'bad', problem, attention: true };
  if (!d.setup.done || d.status === 'pending') return { label: 'In progress', tone: 'warn', problem, attention: false };
  if (issues.length) return { label: 'Needs attention', tone: 'warn', problem, attention: true };
  return { label: 'Set up', tone: 'good', problem: null, attention: false };
}

export type StepState = 'done' | 'error' | 'running' | 'waiting';

// While setup runs, the first step not yet done is the one being worked on.
export function stepStates(steps: DomainSetupStep[], running: boolean): StepState[] {
  const active = steps.findIndex((s) => s.status !== 'done' && s.status !== 'skipped');
  return steps.map((s, i) => (s.status === 'done' || s.status === 'skipped' ? 'done' : s.status === 'error' ? 'error' : (running && i === active) || s.status === 'running' ? 'running' : 'waiting'));
}

export const STEP_BADGE: Record<StepState, { label: string; tone: Tone }> = {
  done: { label: 'Done', tone: 'good' },
  error: { label: 'Failed', tone: 'bad' },
  running: { label: 'Working', tone: 'primary' },
  waiting: { label: 'To do', tone: 'neutral' },
};

export const HEALTH_BADGE: Record<HealthItem['status'], { label: string; tone: Tone }> = {
  ok: { label: 'OK', tone: 'good' },
  warn: { label: 'Warning', tone: 'warn' },
  error: { label: 'Error', tone: 'bad' },
};

// Zones in the Cloudflare accounts that aren't set up here yet, leaving out those the automatic
// setup left for an admin to decide.
export function waitingZones(zones: Zone[] | undefined, skipped: SkippedZone[] | undefined): Zone[] {
  const left = new Set((skipped ?? []).map((s) => s.zoneId));
  return (zones ?? []).filter((z) => !z.connected && z.status === 'active' && z.usable !== false && !left.has(z.id));
}

export function zoneLabel(z: Pick<Zone, 'name' | 'account'>): string {
  return z.account ? `${z.name} (${z.account})` : z.name;
}

// The line under a zone when adding a domain.
export function zoneNote(z: Zone, picked: boolean, inspection: ZoneInspection | undefined, inspecting: boolean): string {
  if (z.connected) return 'Already set up';
  if (z.usable === false) return "The Cloudflare token can't manage this domain. Add it to the token's zone resources.";
  if (!picked) return '';
  if (inspecting) return 'Checking mail records…';
  if (!inspection) return '';
  if (inspection.mxState === 'none') return 'This domain does not receive mail yet.';
  if (inspection.mxState === 'cloudflare') return 'Email Routing is already on for this domain.';
  return `MX points to ${inspection.mx[0]?.host ?? 'another provider'}`;
}

// Activity -----------------------------------------------------------------------------------------

const LABELS: Record<string, string> = {
  'setup.claimed': 'Claimed this instance',
  'auth.login': 'Signed in',
  'auth.owner_recovered': 'Recovered the owner account',
  'account.password_changed': 'Changed their password',
  'account.2fa_enabled': 'Turned on two-factor',
  'account.2fa_disabled': 'Turned off two-factor',
  'account.sessions_revoked': 'Signed out other sessions',
  'account.api_key_created': 'Created an API key',
  'account.api_key_deleted': 'Deleted an API key',
  'account.device_connected': 'Connected a phone',
  'account.device_denied': 'Turned away a phone',
  'account.device_removed': 'Disconnected a phone',
  'account.push_enabled': 'Turned on notifications',
  'account.push_disabled': 'Turned off notifications',
  'user.created': 'Added a user',
  'user.updated': 'Updated a user',
  'user.deleted': 'Deleted a user',
  'user.password_reset': 'Reset a password',
  'user.2fa_reset': 'Reset two-factor',
  'mailbox.created': 'Created an inbox',
  'mailbox.deleted': 'Deleted an inbox',
  'mailbox.members_changed': 'Changed inbox members',
  'alias.created': 'Added an alias',
  'domain.added': 'Added a domain',
  'domain.removed': 'Removed a domain',
  'domain.app_domain': 'Attached the app to a domain',
  'domain.dmarc_enforced': 'Enforced DMARC for',
  'domain.logo_set': 'Set the sender logo at',
  'domain.logo_removed': 'Removed the sender logo of',
  'provider.connected': 'Connected a sending provider',
  'provider.removed': 'Removed a sending provider',
  'cloudflare.token_replaced': 'Replaced the Cloudflare token',
  'storage.r2_enabled': 'Turned on attachments (R2)',
  'storage.mode': 'Changed the storage mode',
  'settings.updated': 'Changed settings',
  'crypto.reencrypted': 'Re-encrypted stored secrets',
  'forwarding.added': 'Added a forwarding address',
  'forwarding.rule_moved': 'Moved a forwarding rule into OpenInbox',
  'forwarding.rule_on': 'Turned on a forwarding rule',
  'forwarding.rule_off': 'Turned off a forwarding rule',
};

// "Maya Chen added a user": the phrase reads as a sentence after the name. Actions this app
// doesn't know yet read as their words: "domain.thing_done" → "domain thing done".
export function actionPhrase(action: string): string {
  const label = LABELS[action];
  return label ? label[0].toLowerCase() + label.slice(1) : action.replace(/[._]+/g, ' ');
}

export function activityLine(e: Pick<AuditEntry, 'action' | 'target' | 'by'>): { who: string; what: string; target: string | null } {
  return { who: e.by ?? 'System', what: actionPhrase(e.action), target: e.target };
}

// Additions are good news, removals bad, sign-ins and security are highlighted, the rest neutral.
export function actionTone(action: string): Tone {
  const [area] = action.split('.');
  if (/deleted|removed|disabled|denied|_off$/.test(action)) return 'bad';
  if (/created|added|connected|enabled|claimed|_on$/.test(action)) return 'good';
  if (area === 'auth' || area === 'account' || /2fa|password/.test(action)) return 'primary';
  return 'neutral';
}

// An entry's details, one "key: value" line each.
export function detailLines(details: Record<string, unknown> | null): string[] {
  if (!details) return [];
  const show = (v: unknown): string => (Array.isArray(v) ? v.map(show).join(', ') : v && typeof v === 'object' ? JSON.stringify(v) : String(v));
  return Object.entries(details)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${show(v)}`);
}

// Mail flow ----------------------------------------------------------------------------------------

export const INBOUND_TONE: Record<InboundStatus, Tone> = { delivered: 'good', spam: 'warn', duplicate: 'neutral', rejected: 'bad', unparsed: 'warn', error: 'bad' };

export const INBOUND_FILTERS: [InboundStatus | null, string][] = [
  [null, 'All'],
  ['delivered', 'Delivered'],
  ['spam', 'Spam'],
  ['rejected', 'Rejected'],
  ['duplicate', 'Duplicate'],
  ['unparsed', 'Unparsed'],
];

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// "To ann@example.net from team@example.com · 5 minutes ago · 2 attempts".
export function failureLine(f: Failure, now = Date.now()): string {
  const who = f.kind === 'failed' ? `To ${f.to.map((t) => t.address).join(', ') || '(nobody)'} from ${f.mailbox}` : `Received by ${f.mailbox}`;
  return `${who} · ${timeAgo(f.at, now)} · ${plural(f.attempts, 'attempt')}`;
}

// Blocks match the sender's whole address or "@" and its domain, so anything else would never
// match.
export function blockPatternError(input: string): string | null {
  const p = input.trim();
  if (/^@[^\s@]+\.[^\s@]+$/.test(p) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p)) return p.length <= 254 ? null : 'That is too long.';
  return 'Enter an address (spammer@example.com) or a domain starting with @ (@example.com).';
}
