// The admin API for people and inboxes: users (GET/POST/PATCH/DELETE /users), their passwords and
// two-factor, inboxes (/mailboxes) with their aliases and members, and the domains new addresses
// go on. Shapes follow the server's src/worker/services/users.ts and mailboxes.ts.
import type { QueryClient } from '@tanstack/react-query';
import type { InboxApi } from './client';
import type { Role } from './types';

export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  status: 'active' | 'disabled';
  totpEnabled: boolean;
  // Still on the temporary password an admin gave them.
  mustChangePassword: boolean;
  createdAt: number;
  lastLoginAt: number | null;
  mailboxes: { id: number; address: string; canSend: boolean }[];
}

export interface AdminMember {
  userId: number;
  name: string;
  email: string;
  canSend: boolean;
}

export interface AdminMailbox {
  id: number;
  address: string;
  displayName: string;
  kind: 'personal' | 'shared';
  domainId: number;
  aliases: { id: number; address: string }[];
  members: AdminMember[];
  threads: number;
  unread: number;
  isCatchAll: boolean;
  createdAt: number;
}

// The part of GET /domains these screens use: where a new address can go.
export interface AdminDomain {
  id: number;
  name: string;
  status: 'pending' | 'active' | 'error' | 'disabled';
}

export interface MemberInput {
  userId: number;
  canSend: boolean;
}

export interface NewUser {
  name: string;
  role: 'admin' | 'member';
  // The sign-in email, when no new inbox is made for them.
  email?: string;
  // A new inbox that becomes their inbox and their sign-in.
  newMailbox?: { localPart: string; domainId: number } | null;
  // Existing inboxes they can read and send from.
  mailboxIds?: number[];
}

// The server makes a temporary password; it is shown once, to pass on.
export interface NewUserResult {
  id: number;
  email: string;
  password: string;
}

export interface UserPatch {
  name?: string;
  role?: 'admin' | 'member';
  status?: 'active' | 'disabled';
  email?: string;
}

export interface NewMailbox {
  localPart: string;
  domainId: number;
  displayName: string;
  kind: 'personal' | 'shared';
  members: MemberInput[];
}

export interface MailboxPatch {
  displayName?: string;
  kind?: 'personal' | 'shared';
}

type Ok = { ok: true };

export const listUsers = (api: InboxApi) => api.admin<AdminUser[]>('GET', '/users');
export const createUser = (api: InboxApi, input: NewUser) => api.admin<NewUserResult>('POST', '/users', input);
export const updateUser = (api: InboxApi, id: number, patch: UserPatch) => api.admin<Ok>('PATCH', `/users/${id}`, patch);
// Signs them out everywhere and deletes their API keys and connected phones.
export const resetPassword = (api: InboxApi, id: number) => api.admin<{ password: string }>('POST', `/users/${id}/reset-password`);
export const resetTwoFactor = (api: InboxApi, id: number) => api.admin<Ok>('POST', `/users/${id}/reset-2fa`);
// `reassignTo` gets their inbox access and assigned conversations.
export const deleteUser = (api: InboxApi, id: number, reassignTo?: number | null) =>
  api.admin<Ok>('DELETE', `/users/${id}${reassignTo ? `?reassignTo=${reassignTo}` : ''}`);

export const listMailboxes = (api: InboxApi) => api.admin<AdminMailbox[]>('GET', '/mailboxes');
export const createMailbox = (api: InboxApi, input: NewMailbox) => api.admin<{ id: number }>('POST', '/mailboxes', input);
export const updateMailbox = (api: InboxApi, id: number, patch: MailboxPatch) => api.admin<Ok>('PATCH', `/mailboxes/${id}`, patch);
// The server wants the address typed out, so a slip can't delete an inbox and its mail.
export const deleteMailbox = (api: InboxApi, id: number, confirmAddress: string) =>
  api.admin<Ok>('DELETE', `/mailboxes/${id}?confirm=${encodeURIComponent(confirmAddress)}`);
export const addAlias = (api: InboxApi, id: number, localPart: string, domainId: number) =>
  api.admin<{ address: string }>('POST', `/mailboxes/${id}/aliases`, { localPart, domainId });
export const removeAlias = (api: InboxApi, id: number, aliasId: number) => api.admin<Ok>('DELETE', `/mailboxes/${id}/aliases/${aliasId}`);
// Replaces the whole member list.
export const setMembers = (api: InboxApi, id: number, members: MemberInput[]) => api.admin<Ok>('PUT', `/mailboxes/${id}/members`, { members });

export const listDomains = (api: InboxApi) => api.admin<AdminDomain[]>('GET', '/domains');

// Each holds the server's answer as is, so other admin screens can share them.
export const peopleKeys = {
  users: (account: string | undefined) => ['admin', account, 'users'] as const,
  mailboxes: (account: string | undefined) => ['admin', account, 'mailboxes'] as const,
  domains: (account: string | undefined) => ['admin', account, 'domains'] as const,
};

// After a change: every admin list and count, and this person's own inboxes, which an inbox or
// membership change can add or take away.
export function refreshPeople(qc: QueryClient, account: string | undefined): Promise<unknown> {
  return Promise.all([qc.invalidateQueries({ queryKey: ['admin', account] }), qc.invalidateQueries({ queryKey: ['mailboxes', account] })]);
}
