import type { AdminMailbox, AdminUser } from '@/api/admin-people';
import {
  accessChoices,
  accessOf,
  confirmsAddress,
  filterMailboxes,
  filterUsers,
  inboxesLabel,
  lastSignIn,
  mailboxSummary,
  membersLabel,
  newUserBody,
  personLabel,
  suggestLocalPart,
  timeAgo,
  userCounts,
  userPatch,
  userRules,
  withAccess,
} from '../admin-people';

const user = (over: Partial<AdminUser>): AdminUser => ({
  id: 1,
  email: 'ann@example.com',
  name: 'Ann Smith',
  role: 'member',
  status: 'active',
  totpEnabled: false,
  mustChangePassword: false,
  createdAt: 0,
  lastLoginAt: null,
  mailboxes: [],
  ...over,
});

const mailbox = (over: Partial<AdminMailbox>): AdminMailbox => ({
  id: 1,
  address: 'sales@example.com',
  displayName: 'Sales',
  kind: 'shared',
  domainId: 1,
  aliases: [],
  members: [],
  threads: 0,
  unread: 0,
  isCatchAll: false,
  createdAt: 0,
  ...over,
});

describe('what the server allows on an account', () => {
  it("protects the owner and keeps people from locking themselves out", () => {
    expect(userRules({ id: 1, role: 'owner' }, 2)).toMatchObject({ canChangeRole: false, canChangeStatus: false, canDelete: false, canResetPassword: false });
    expect(userRules({ id: 1, role: 'owner' }, 1)).toMatchObject({ canResetPassword: true, canResetTwoFactor: true, canDelete: false });
    expect(userRules({ id: 2, role: 'admin' }, 2)).toMatchObject({ isMe: true, canChangeStatus: false, canDelete: false, canChangeRole: true });
    expect(userRules({ id: 3, role: 'member' }, 2)).toMatchObject({ canChangeRole: true, canChangeStatus: true, canDelete: true });
  });

  it('sends only what changed, and never a new role for the owner', () => {
    const ann = user({});
    expect(userPatch(ann, { name: ' Ann Smith ', email: 'ANN@example.com', role: 'member' })).toEqual({});
    expect(userPatch(ann, { name: 'Ann Jones', email: 'ann@example.com', role: 'admin' })).toEqual({ name: 'Ann Jones', role: 'admin' });
    expect(userPatch(user({ role: 'owner' }), { name: 'Ann Smith', email: 'ann@example.com', role: 'member' })).toEqual({});
  });
});

describe('adding a person', () => {
  it('suggests an address from the name and builds the request', () => {
    expect(suggestLocalPart('Ann Smith-Jones!')).toBe('ann.smith.jones');
    expect(newUserBody({ name: ' Ann Smith ', role: 'member', mode: 'new', localPart: '', domainId: 4, email: '', mailboxIds: [7] })).toEqual({
      name: 'Ann Smith',
      role: 'member',
      email: undefined,
      newMailbox: { localPart: 'ann.smith', domainId: 4 },
      mailboxIds: [7],
    });
    expect(newUserBody({ name: 'Bob', role: 'admin', mode: 'existing', localPart: 'x', domainId: 4, email: ' bob@else.test ', mailboxIds: [] })).toMatchObject({
      email: 'bob@else.test',
      newMailbox: null,
    });
  });

  it('tells people apart when two have the same name', () => {
    const all = [user({ id: 1 }), user({ id: 2, email: 'ann@other.test' }), user({ id: 3, name: 'Bob' })];
    expect(personLabel(all[0], all)).toBe('Ann Smith (ann@example.com)');
    expect(personLabel(all[2], all)).toBe('Bob');
  });
});

describe('lists', () => {
  const people = [
    user({ id: 1, role: 'owner', name: 'Owner' }),
    user({ id: 2, role: 'admin', name: 'Admin' }),
    user({ id: 3, status: 'disabled', name: 'Gone', mailboxes: [{ id: 9, address: 'support@example.com', canSend: true }] }),
  ];
  it('filters people by role, status and inbox', () => {
    expect(filterUsers(people, '', 'admins').map((u) => u.id)).toEqual([1, 2]);
    expect(filterUsers(people, 'support', 'all').map((u) => u.id)).toEqual([3]);
    expect(userCounts(people)).toEqual({ all: 3, admins: 2, members: 1, disabled: 1 });
    expect(inboxesLabel(people[2])).toBe('support@example.com');
    expect(inboxesLabel(people[0])).toBe('No inboxes');
  });

  it('filters and sums up inboxes', () => {
    const list = [mailbox({ aliases: [{ id: 1, address: 'hello@example.com' }], members: [{ userId: 1, name: 'Ann', email: 'a@x', canSend: true } as never] }), mailbox({ id: 2, kind: 'personal', address: 'ann@example.com', displayName: 'Ann' })];
    expect(filterMailboxes(list, 'hello', 'all').map((m) => m.id)).toEqual([1]);
    expect(filterMailboxes(list, '', 'personal').map((m) => m.id)).toEqual([2]);
    expect(mailboxSummary(list[0])).toBe('Shared · Ann · 1 alias');
    expect(membersLabel([{ name: 'Ann', email: 'a' }, { name: '', email: 'b@x' }, { name: 'Cy', email: 'c' }])).toBe('Ann, b@x +1');
  });
});

describe('inbox access', () => {
  const members = [
    { userId: 1, canSend: true },
    { userId: 2, canSend: false },
  ];
  it('changes one person and keeps the order of the rest', () => {
    expect(accessOf(members, 2)).toBe('read');
    expect(accessOf(members, 3)).toBe('none');
    expect(withAccess(members, 2, 'send')).toEqual([
      { userId: 1, canSend: true },
      { userId: 2, canSend: true },
    ]);
    expect(withAccess(members, 1, 'none')).toEqual([{ userId: 2, canSend: false }]);
    expect(withAccess(members, 3, 'read')).toEqual([...members, { userId: 3, canSend: false }]);
  });
  it("doesn't offer taking away access someone doesn't have", () => {
    expect(accessChoices('none').map((c) => c.access)).toEqual(['send', 'read']);
    expect(accessChoices('read').map((c) => c.access)).toEqual(['send', 'read', 'none']);
  });
});

it('says how long ago, and when someone never signed in', () => {
  const now = Date.UTC(2026, 10, 24, 12);
  expect(timeAgo(now - 10_000, now)).toBe('just now');
  expect(timeAgo(now - 5 * 60_000, now)).toBe('5 minutes ago');
  expect(timeAgo(now - 2 * 86_400_000, now)).toBe('2 days ago');
  expect(lastSignIn({ lastLoginAt: null, mustChangePassword: true }, now)).toBe('Not signed in yet');
  expect(confirmsAddress(' SALES@example.com ', 'sales@example.com')).toBe(true);
});
