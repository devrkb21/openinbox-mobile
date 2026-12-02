import { alertTarget } from '../push-target';

const accounts = [
  { id: 'https://mail.a.test#1', server: 'https://mail.a.test', userId: 1 },
  { id: 'https://mail.b.test#1', server: 'https://mail.b.test', userId: 1 },
  { id: 'https://mail.b.test#7', server: 'https://mail.b.test', userId: 7 },
];

describe('which account an alert is for', () => {
  it('matches the server and the user', () => {
    expect(alertTarget(accounts, { kind: 'mail', threadId: 42, userId: 1, server: 'https://mail.b.test/' })).toEqual({ accountId: 'https://mail.b.test#1', threadId: 42 });
  });
  it('falls back to the user when the server reports another address, if only one account fits', () => {
    expect(alertTarget(accounts, { kind: 'mail', threadId: 42, userId: 7, server: null })).toEqual({ accountId: 'https://mail.b.test#7', threadId: 42 });
    expect(alertTarget(accounts, { kind: 'mail', threadId: 42, userId: 1, server: 'https://other.test' })).toBeNull();
  });
  it('ignores alerts that are not about mail or are malformed', () => {
    expect(alertTarget(accounts, { kind: 'other', threadId: 42, userId: 1 })).toBeNull();
    expect(alertTarget(accounts, { kind: 'mail', threadId: 'x', userId: 1 })).toBeNull();
    expect(alertTarget(accounts, { kind: 'mail', threadId: 42, userId: 99, server: 'https://mail.a.test' })).toBeNull();
    expect(alertTarget(accounts, null)).toBeNull();
  });
});
