import type { Address, Mailbox, Message } from '@/api/types';
import { canReplyAll, fullAddress, messageTime, ownAddresses, recipientsLabel, replyAllRecipients, replyTarget, untilLabel } from '../conversation';

const a = (address: string, name = ''): Address => ({ name, address });
const message = (m: Partial<Message>): Message => ({
  id: 1,
  direction: 'in',
  status: 'received',
  from: a('ann@example.net', 'Ann'),
  to: [a('me@example.org')],
  cc: [],
  replyTo: null,
  subject: 'Hi',
  snippet: '',
  sentAt: 0,
  isRead: true,
  text: '',
  html: null,
  messageId: null,
  attachments: [],
  ...m,
});
const mailbox: Mailbox = { id: 1, address: 'me@example.org', displayName: 'Me', kind: 'personal', canSend: true, addresses: ['Alias@Example.org'] };

describe('fullAddress', () => {
  it('shows the name and address, or the address alone', () => {
    expect(fullAddress(a('ann@example.net', 'Ann'))).toBe('Ann <ann@example.net>');
    expect(fullAddress(a('ann@example.net', ' '))).toBe('ann@example.net');
    expect(fullAddress(a('ann@example.net', 'ann@example.net'))).toBe('ann@example.net');
  });
});

describe('reply all', () => {
  const own = ownAddresses(mailbox, 'me@example.org');

  it("collects the mailbox's own addresses", () => {
    expect(own).toEqual(['me@example.org', 'alias@example.org']);
    expect(ownAddresses(undefined, 'Me@Example.org')).toEqual(['me@example.org']);
  });

  it('is not offered for mail between two people', () => {
    expect(canReplyAll(message({}), own)).toBe(false);
    expect(canReplyAll(message({ to: [a('alias@example.org')] }), own)).toBe(false);
  });

  it('is offered when others were written to as well', () => {
    const m = message({ to: [a('me@example.org'), a('bob@example.net')], cc: [a('Ann@Example.net')] });
    expect(replyAllRecipients(m, own).map((x) => x.address)).toEqual(['ann@example.net', 'bob@example.net']);
    expect(canReplyAll(m, own)).toBe(true);
  });

  it('writes to the Reply-To instead of the sender', () => {
    const m = message({ replyTo: a('list@example.net'), to: [a('me@example.org')] });
    expect(replyAllRecipients(m, own).map((x) => x.address)).toEqual(['list@example.net']);
  });

  it('counts the recipients of sent mail, not the sender', () => {
    const sent = message({ direction: 'out', from: a('me@example.org'), to: [a('ann@example.net')] });
    expect(canReplyAll(sent, own)).toBe(false);
    expect(canReplyAll({ ...sent, cc: [a('bob@example.net')] }, own)).toBe(true);
  });
});

describe('untilLabel', () => {
  it('names the day within the week, and the date after', () => {
    const now = new Date(2026, 10, 18, 9, 30); // Wednesday
    expect(untilLabel(new Date(2026, 10, 19, 8, 0).getTime(), now)).toMatch(/ 08:00$/);
    expect(untilLabel(new Date(2026, 11, 2, 8, 0).getTime(), now)).toMatch(/^2 .+ 08:00$/);
  });
});

describe('replyTarget', () => {
  it('is the sender, or their Reply-To', () => {
    expect(replyTarget(message({}))?.address).toBe('ann@example.net');
    expect(replyTarget(message({ replyTo: a('list@example.net') }))?.address).toBe('list@example.net');
  });
  it('is whoever sent mail went to', () => {
    const sent = message({ direction: 'out', from: a('me@example.org'), to: [a('bob@example.net', 'Bob'), a('ann@example.net')] });
    expect(replyTarget(sent)?.name).toBe('Bob');
    expect(replyTarget({ ...sent, to: [] })).toBeUndefined();
  });
});

describe('recipientsLabel', () => {
  const own = ['me@example.org', 'alias@example.org'];
  it('names everyone it went to, the reader as "me"', () => {
    const m = message({ to: [a('Me@Example.org', 'Me Myself'), a('bob@example.net', 'Bob Stone')], cc: [a('cy@example.net')] });
    expect(recipientsLabel(m, own)).toBe('me, Bob Stone, cy@example.net');
  });
  it('says "me" once, and so when nobody is listed', () => {
    expect(recipientsLabel(message({ to: [a('me@example.org'), a('alias@example.org')] }), own)).toBe('me');
    expect(recipientsLabel(message({ to: [] }), own)).toBe('(nobody)');
  });
});

describe('messageTime', () => {
  const now = new Date(2026, 10, 18, 9, 30);
  it('shows the time today, the day and time this year, the date before', () => {
    expect(messageTime(new Date(2026, 10, 18, 8, 5).getTime(), now)).toBe('08:05');
    expect(messageTime(new Date(2026, 2, 4, 14, 0).getTime(), now)).toBe('4 Mar, 14:00');
    expect(messageTime(new Date(2025, 10, 21, 14, 0).getTime(), now)).toBe('21/11/2025');
  });
});
