import type { ThreadSummary } from '@/api/types';
import {
  dayLabel,
  daysAgo,
  emptyMessage,
  filteredEmptyTitle,
  filtersFor,
  filterThreads,
  groupsByDay,
  listCaption,
  listItems,
  mailboxLabel,
  matchesFilter,
  noResultsTitle,
  timeOfDay,
  toggleFilter,
  unreadLabel,
} from '../mail-list';

function thread(id: number, extra: Partial<ThreadSummary> = {}): ThreadSummary {
  return {
    id,
    mailboxId: 1,
    folder: 'inbox',
    subject: `Subject ${id}`,
    snippet: '',
    participants: [],
    messageCount: 1,
    unreadCount: 0,
    draftCount: 0,
    hasAttachments: false,
    starred: false,
    lastMessageAt: id,
    snoozedUntil: null,
    labels: [],
    ...extra,
  };
}

// Wednesday 2 December 2026, 10:30, on the clock of whoever runs the tests.
const NOW = new Date(2026, 11, 2, 10, 30);
const at = (year: number, month: number, day: number, hour = 9, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime();

describe('quick filters', () => {
  const unread = thread(1, { unreadCount: 2 });
  const withFile = thread(2, { hasAttachments: true });
  const starred = thread(3, { starred: true, unreadCount: 1 });
  const plain = thread(4);
  const all = [unread, withFile, starred, plain];

  it('matches unread, attachments and starred', () => {
    expect(matchesFilter(unread, 'unread')).toBe(true);
    expect(matchesFilter(plain, 'unread')).toBe(false);
    expect(matchesFilter(withFile, 'attachments')).toBe(true);
    expect(matchesFilter(unread, 'attachments')).toBe(false);
    expect(matchesFilter(starred, 'starred')).toBe(true);
    expect(matchesFilter(plain, 'starred')).toBe(false);
  });

  it('keeps the list as it is when no filter is on', () => {
    expect(filterThreads(all, [])).toBe(all);
  });

  it('keeps what passes every filter that is on, in order', () => {
    expect(filterThreads(all, ['unread']).map((t) => t.id)).toEqual([1, 3]);
    expect(filterThreads(all, ['attachments']).map((t) => t.id)).toEqual([2]);
    expect(filterThreads(all, ['unread', 'starred']).map((t) => t.id)).toEqual([3]);
    expect(filterThreads(all, ['unread', 'attachments'])).toEqual([]);
  });

  it('turns a filter on and off', () => {
    expect(toggleFilter([], 'unread')).toEqual(['unread']);
    expect(toggleFilter(['unread'], 'starred')).toEqual(['unread', 'starred']);
    expect(toggleFilter(['unread', 'starred'], 'unread')).toEqual(['starred']);
  });

  it('offers no Starred filter in the Starred view', () => {
    expect(filtersFor('inbox')).toEqual(['unread', 'attachments', 'starred']);
    expect(filtersFor('starred')).toEqual(['unread', 'attachments']);
  });
});

describe('days', () => {
  it('counts calendar days, not 24 hours', () => {
    expect(daysAgo(at(2026, 12, 2, 0, 1), NOW)).toBe(0);
    expect(daysAgo(at(2026, 12, 1, 23, 59), NOW)).toBe(1);
    expect(daysAgo(at(2026, 11, 25), NOW)).toBe(7);
    expect(daysAgo(at(2026, 12, 3), NOW)).toBe(-1);
  });

  it('names today, yesterday, the last week by weekday, then dates', () => {
    expect(dayLabel(at(2026, 12, 2, 0, 1), NOW)).toBe('Today');
    expect(dayLabel(at(2026, 12, 1, 23, 59), NOW)).toBe('Yesterday');
    expect(dayLabel(at(2026, 11, 30), NOW)).toBe('Monday');
    expect(dayLabel(at(2026, 11, 26), NOW)).toBe('Thursday');
    // A week ago is a Wednesday too: a date, so it can't be taken for this week's.
    expect(dayLabel(at(2026, 11, 25), NOW)).toBe('25 November');
    expect(dayLabel(at(2026, 1, 5), NOW)).toBe('5 January');
    expect(dayLabel(at(2025, 12, 31), NOW)).toBe('31 December 2025');
  });

  it('gives a date to a day in the future', () => {
    expect(dayLabel(at(2026, 12, 3), NOW)).toBe('3 December');
  });

  it('writes the time of day with two digits', () => {
    expect(timeOfDay(at(2026, 12, 2, 9, 5))).toBe('09:05');
    expect(timeOfDay(at(2026, 12, 2, 14, 30))).toBe('14:30');
  });
});

describe('list items', () => {
  it('puts a heading above each day and lines between its conversations', () => {
    const items = listItems([thread(1, { lastMessageAt: at(2026, 12, 2, 9, 5) }), thread(2, { lastMessageAt: at(2026, 12, 2, 8, 0) }), thread(3, { lastMessageAt: at(2026, 12, 1, 18, 45) })], true, NOW);
    expect(items.map((i) => (i.kind === 'heading' ? i.title : `${i.thread.id} ${i.time} ${i.divider ? 'line' : 'end'}`))).toEqual(['Today', '1 09:05 line', '2 08:00 end', 'Yesterday', '3 18:45 end']);
  });

  it('gives every row its own key', () => {
    const items = listItems([thread(1, { lastMessageAt: at(2026, 12, 2) }), thread(2, { lastMessageAt: at(2026, 12, 1) }), thread(3, { lastMessageAt: at(2026, 11, 20) }), thread(4, { lastMessageAt: at(2026, 11, 20) })], true, NOW);
    const keys = items.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(['day:0', 'thread:1', 'day:1', 'thread:2', 'day:12', 'thread:3', 'thread:4']);
  });

  it('keeps a newer conversation that is out of order under the heading above it, with its date', () => {
    const items = listItems([thread(1, { lastMessageAt: at(2026, 12, 1, 12, 0) }), thread(2, { lastMessageAt: at(2026, 12, 2, 9, 0) }), thread(3, { lastMessageAt: at(2026, 11, 30, 7, 0) })], true, NOW);
    expect(items.map((i) => (i.kind === 'heading' ? i.title : `${i.thread.id} ${i.time}`))).toEqual(['Yesterday', '1 12:00', '2 09:00', 'Monday', '3 07:00']);
    // Today's, under Yesterday: "09:00" is what shortDate gives for today.
    expect(items.filter((i) => i.kind === 'heading')).toHaveLength(2);
  });

  it('shows the date, not the time, for an older conversation out of order', () => {
    const items = listItems([thread(1, { lastMessageAt: at(2026, 11, 20, 12, 0) }), thread(2, { lastMessageAt: at(2026, 11, 25, 9, 0) })], true, NOW);
    expect(items.map((i) => (i.kind === 'heading' ? i.title : i.time))).toEqual(['20 November', '12:00', '25 Nov']);
  });

  it('has no headings when not grouped, and shows dates', () => {
    const items = listItems([thread(1, { lastMessageAt: at(2026, 12, 2, 9, 5) }), thread(2, { lastMessageAt: at(2026, 11, 20) })], false, NOW);
    expect(items.map((i) => (i.kind === 'heading' ? i.title : `${i.time} ${i.divider ? 'line' : 'end'}`))).toEqual(['09:05 line', '20 Nov end']);
  });

  it('is empty for no conversations', () => {
    expect(listItems([], true, NOW)).toEqual([]);
  });

  it('groups every view by day but Snoozed', () => {
    expect(groupsByDay('inbox')).toBe(true);
    expect(groupsByDay('sent')).toBe(true);
    expect(groupsByDay('allmail')).toBe(true);
    expect(groupsByDay('snoozed')).toBe(false);
  });
});

describe('words', () => {
  it('counts unread conversations, not messages', () => {
    expect(unreadLabel([thread(1), thread(2)])).toBe('');
    expect(unreadLabel([thread(1, { unreadCount: 4 }), thread(2), thread(3, { unreadCount: 1 })])).toBe('2 unread');
    expect(unreadLabel([thread(1, { unreadCount: 4 })], true)).toBe('1+ unread');
  });

  it('names the mailbox', () => {
    const boxes = [
      { id: 1, address: 'ann@example.net' },
      { id: 2, address: 'team@example.net' },
    ];
    expect(mailboxLabel('all', boxes)).toBe('All inboxes');
    expect(mailboxLabel(2, boxes)).toBe('team@example.net');
    expect(mailboxLabel(9, boxes)).toBe('All inboxes');
    expect(mailboxLabel('all', [boxes[0]])).toBe('ann@example.net');
    expect(mailboxLabel('all', undefined)).toBe('All inboxes');
  });

  it('writes the line under the title', () => {
    expect(listCaption({ mailbox: 'All inboxes' })).toBe('All inboxes');
    expect(listCaption({ mailbox: 'All inboxes', unread: '3 unread' })).toBe('All inboxes · 3 unread');
    expect(listCaption({ mailbox: 'ann@example.net', unread: '3 unread', search: 'invoice' })).toBe('“invoice” · ann@example.net');
  });

  it('has a sentence for every empty view', () => {
    expect(emptyMessage('inbox').title).toBe("You're all caught up");
    for (const view of ['inbox', 'starred', 'snoozed', 'sent', 'drafts', 'archive', 'allmail', 'spam', 'trash'] as const) {
      expect(emptyMessage(view).title).toBeTruthy();
      expect(emptyMessage(view).text).toBeTruthy();
    }
  });

  it('says what a filter or a search came up without', () => {
    expect(filteredEmptyTitle(['unread'])).toBe('No unread conversations here');
    expect(filteredEmptyTitle(['attachments'])).toBe('No conversations with attachments here');
    expect(filteredEmptyTitle(['starred'])).toBe('No starred conversations here');
    expect(filteredEmptyTitle(['unread', 'starred'])).toBe('Nothing matches these filters');
    expect(noResultsTitle('invoice')).toBe('No results for “invoice”');
  });
});
