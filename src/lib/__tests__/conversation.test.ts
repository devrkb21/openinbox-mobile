import type { Address, Mailbox, Message } from '@/api/types';
import { canReplyAll, fullAddress, ownAddresses, replyAllRecipients, untilLabel } from '../conversation';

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
