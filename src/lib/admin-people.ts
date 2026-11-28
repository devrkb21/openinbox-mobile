// What the user and inbox admin screens show and send, kept apart from the screens so it can be
// tested. Filters, labels and rules mirror the web app's Users and Inboxes pages.
import type { AdminMailbox, AdminUser, MemberInput, NewUser, UserPatch } from '@/api/admin-people';
import type { Role } from '@/api/types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The server's own words when it refuses something ("The owner cannot be demoted or disabled.").
export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// "21 Nov 2026".
export function dayLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// "just now", "5 minutes ago", "3 hours ago", "2 days ago", then the date.
export function timeAgo(ms: number, now = Date.now()): string {
  const diff = now - ms;
  const abs = Math.abs(diff);
  if (abs < 45_000) return 'just now';
  const say = (n: number, unit: string) => (diff >= 0 ? `${plural(n, unit)} ago` : `in ${plural(n, unit)}`);
  if (abs < HOUR) return say(Math.round(abs / MINUTE), 'minute');
  if (abs < DAY) return say(Math.round(abs / HOUR), 'hour');
  if (abs < 30 * DAY) return say(Math.round(abs / DAY), 'day');
  return dayLabel(ms);
}

export function roleLabel(role: Role): string {
  return role === 'owner' ? 'Owner' : role === 'admin' ? 'Admin' : 'Member';
}

// Someone still on the temporary password hasn't used it yet.
export function lastSignIn(u: Pick<AdminUser, 'lastLoginAt' | 'mustChangePassword'>, now = Date.now()): string {
  return u.lastLoginAt ? timeAgo(u.lastLoginAt, now) : u.mustChangePassword ? 'Not signed in yet' : 'Never signed in';
}

// Users list -----------------------------------------------------------------------------------

export type UserFilter = 'all' | 'admins' | 'members' | 'disabled';

function inFilter(u: AdminUser, filter: UserFilter): boolean {
  if (filter === 'admins') return u.role !== 'member';
  if (filter === 'members') return u.role === 'member';
  if (filter === 'disabled') return u.status === 'disabled';
  return true;
}

// By name, sign-in email or any inbox they can read.
export function filterUsers(users: AdminUser[], query: string, filter: UserFilter): AdminUser[] {
  const q = query.trim().toLowerCase();
  return users.filter(
    (u) => inFilter(u, filter) && (!q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q) || u.mailboxes.some((m) => m.address.includes(q))),
  );
}

export function userCounts(users: AdminUser[]): Record<UserFilter, number> {
  return {
    all: users.length,
    admins: users.filter((u) => inFilter(u, 'admins')).length,
    members: users.filter((u) => inFilter(u, 'members')).length,
    disabled: users.filter((u) => inFilter(u, 'disabled')).length,
  };
}

// "support@x.test +2", or "No inboxes".
export function inboxesLabel(u: Pick<AdminUser, 'mailboxes'>): string {
  if (!u.mailboxes.length) return 'No inboxes';
  return u.mailboxes.length > 1 ? `${u.mailboxes[0].address} +${u.mailboxes.length - 1}` : u.mailboxes[0].address;
}

// What the server allows on someone's account (src/worker/services/users.ts): the owner can't be
// demoted, disabled or deleted, and only the owner resets the owner's password or two-factor;
// nobody disables or deletes themselves.
export interface UserRules {
  isOwner: boolean;
  isMe: boolean;
  canChangeRole: boolean;
  canChangeStatus: boolean;
  canResetPassword: boolean;
  canResetTwoFactor: boolean;
  canDelete: boolean;
}

export function userRules(u: Pick<AdminUser, 'id' | 'role'>, meId: number | undefined): UserRules {
  const isOwner = u.role === 'owner';
  const isMe = u.id === meId;
  return {
    isOwner,
    isMe,
    canChangeRole: !isOwner,
    canChangeStatus: !isOwner && !isMe,
    canResetPassword: !isOwner || isMe,
    canResetTwoFactor: !isOwner || isMe,
    canDelete: !isOwner && !isMe,
  };
}

// Only what changed, so saving a name doesn't also rewrite the email or role.
export function userPatch(u: AdminUser, form: { name: string; email: string; role: 'admin' | 'member' }): UserPatch {
  const patch: UserPatch = {};
  const name = form.name.trim();
  const email = form.email.trim().toLowerCase();
  if (name && name !== u.name) patch.name = name;
  if (email && email !== u.email) patch.email = email;
  if (u.role !== 'owner' && form.role !== u.role) patch.role = form.role;
  return patch;
}

// "Ann Smith" → "ann.smith", the address offered for a new person's inbox.
export function suggestLocalPart(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '');
}

export type NewUserMode = 'new' | 'existing';

// The body of POST /users, as the web app's Add a user dialog sends it.
export function newUserBody(form: {
  name: string;
  role: 'admin' | 'member';
  mode: NewUserMode;
  localPart: string;
  domainId: number | null;
  email: string;
  mailboxIds: number[];
}): NewUser {
  const name = form.name.trim();
  return {
    name,
    role: form.role,
    email: form.mode === 'existing' ? form.email.trim() : undefined,
    newMailbox: form.mode === 'new' && form.domainId ? { localPart: form.localPart.trim() || suggestLocalPart(name), domainId: form.domainId } : null,
    mailboxIds: form.mailboxIds,
  };
}

// What to pass on to someone with a temporary password, row by row and as one text to copy.
export function signInDetails(server: string, email: string, password: string): { rows: [string, string][]; text: string } {
  return {
    rows: [
      ['Sign in at', server.replace(/^https?:\/\//, '')],
      ['Email', email],
      ['Password', password],
    ],
    text: `Sign in at ${server}\nEmail: ${email}\nPassword: ${password}`,
  };
}

// A person's name in a list to pick from, with their email when someone else has the same name.
export function personLabel(u: { id: number; name: string; email: string }, all: { id: number; name: string; email: string }[]): string {
  const label = u.name.trim() || u.email;
  return all.some((o) => o.id !== u.id && (o.name.trim() || o.email) === label) ? `${label} (${u.email})` : label;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || 'them';
}

// Inbox access ---------------------------------------------------------------------------------

// Read and send, read only, or none.
export type Access = 'send' | 'read' | 'none';

export const ACCESS_LABELS: Record<Access, string> = { send: 'Can read and send', read: 'Read only', none: 'No access' };

export function accessOf(members: MemberInput[], userId: number): Access {
  const m = members.find((x) => x.userId === userId);
  return !m ? 'none' : m.canSend ? 'send' : 'read';
}

// The choices in the sheet that changes someone's access, the current one ticked. `noneLabel`
// fits where it's asked: "No access" for a person, "Remove from this inbox" for a member.
export function accessChoices(current: Access, noneLabel = ACCESS_LABELS.none): { access: Access; label: string; detail?: string; danger?: boolean }[] {
  const tick = (a: Access, label: string) => (a === current ? `${label}  ✓` : label);
  const choices: { access: Access; label: string; detail?: string; danger?: boolean }[] = [
    { access: 'send', label: tick('send', ACCESS_LABELS.send), detail: 'Reads this inbox and sends from it.' },
    { access: 'read', label: tick('read', ACCESS_LABELS.read), detail: "Reads this inbox but can't send from it." },
  ];
  // Taking away access someone doesn't have isn't a choice.
  if (current !== 'none') choices.push({ access: 'none', label: noneLabel, danger: true });
  return choices;
}

// The member list with one person's access changed; members keep their order. Access is stored
// per inbox, so changing it means sending the inbox's whole list (PUT /mailboxes/:id/members).
export function withAccess(members: MemberInput[], userId: number, access: Access): MemberInput[] {
  const others = members.map((m) => ({ userId: m.userId, canSend: m.canSend }));
  if (access === 'none') return others.filter((m) => m.userId !== userId);
  const canSend = access === 'send';
  if (others.some((m) => m.userId === userId)) return others.map((m) => (m.userId === userId ? { userId, canSend } : m));
  return [...others, { userId, canSend }];
}

// Inboxes list ---------------------------------------------------------------------------------

export type KindFilter = 'all' | 'personal' | 'shared';

// By address, display name or alias.
export function filterMailboxes(list: AdminMailbox[], query: string, kind: KindFilter): AdminMailbox[] {
  const q = query.trim().toLowerCase();
  return list.filter(
    (m) => (kind === 'all' || m.kind === kind) && (!q || m.address.includes(q) || m.displayName.toLowerCase().includes(q) || m.aliases.some((a) => a.address.includes(q))),
  );
}

export function mailboxCounts(list: AdminMailbox[]): Record<KindFilter, number> {
  return {
    all: list.length,
    personal: list.filter((m) => m.kind === 'personal').length,
    shared: list.filter((m) => m.kind === 'shared').length,
  };
}

export function kindLabel(kind: AdminMailbox['kind']): string {
  return kind === 'shared' ? 'Shared' : 'Personal';
}

// "Ann, Bob +1", or "Nobody".
export function membersLabel(members: { name: string; email: string }[], max = 2): string {
  if (!members.length) return 'Nobody';
  const names = members.map((m) => m.name.trim() || m.email);
  return names.length > max ? `${names.slice(0, max).join(', ')} +${names.length - max}` : names.join(', ');
}

// The second line of a member: their email under their name, and whether they're read only.
export function memberDetail(m: { name: string; email: string; canSend: boolean }): string | undefined {
  const parts = [m.name.trim() ? m.email : '', m.canSend ? '' : 'read only'].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

// The second line of an inbox in the list: its type, who reads it, and its aliases.
export function mailboxSummary(m: AdminMailbox): string {
  const parts = [kindLabel(m.kind), membersLabel(m.members)];
  if (m.aliases.length) parts.push(plural(m.aliases.length, 'alias', 'aliases'));
  return parts.join(' · ');
}

// The address typed to confirm deleting an inbox and all its mail.
export function confirmsAddress(typed: string, address: string): boolean {
  return typed.trim().toLowerCase() === address.toLowerCase();
}
