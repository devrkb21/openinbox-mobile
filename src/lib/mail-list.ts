// What the mail list shows around the conversations: the quick filters, the day headings, the
// line under the title and the words for an empty view. Kept apart from React so it can be tested.
import type { Mailbox, ThreadSummary, View } from '@/api/types';
import { shortDate } from './format';

export const VIEW_TITLES: Record<View, string> = {
  inbox: 'Inbox',
  starred: 'Starred',
  snoozed: 'Snoozed',
  sent: 'Sent',
  drafts: 'Drafts',
  archive: 'Archive',
  allmail: 'All mail',
  spam: 'Spam',
  trash: 'Trash',
};

// The views in the drawer, in its order.
export const DRAWER_VIEWS: View[] = ['inbox', 'starred', 'snoozed', 'sent', 'drafts', 'archive', 'spam', 'trash'];

// ── Quick filters ──────────────────────────────────────────────────────────────────────────

export type QuickFilter = 'unread' | 'attachments' | 'starred';

export function matchesFilter(thread: ThreadSummary, filter: QuickFilter): boolean {
  if (filter === 'unread') return thread.unreadCount > 0;
  if (filter === 'attachments') return thread.hasAttachments;
  return thread.starred;
}

// The conversations that pass every filter that's on. The same array when none is.
export function filterThreads(threads: ThreadSummary[], filters: readonly QuickFilter[]): ThreadSummary[] {
  if (!filters.length) return threads;
  return threads.filter((t) => filters.every((f) => matchesFilter(t, f)));
}

export function toggleFilter(filters: readonly QuickFilter[], filter: QuickFilter): QuickFilter[] {
  return filters.includes(filter) ? filters.filter((f) => f !== filter) : [...filters, filter];
}

// The filters a view offers: Starred would do nothing in the Starred view.
export function filtersFor(view: View): QuickFilter[] {
  return view === 'starred' ? ['unread', 'attachments'] : ['unread', 'attachments', 'starred'];
}

// ── Days ───────────────────────────────────────────────────────────────────────────────────

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Midnight at the start of a date's day, on the phone's clock.
function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// Whole calendar days from a time to now: 0 today, 1 yesterday, negative in the future. Rounded,
// because a day is 23 or 25 hours long when the clocks change.
export function daysAgo(ms: number, now = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(new Date(ms))) / 86_400_000);
}

// "Today", "Yesterday", "Monday" for the last week, then "21 November" and, for another year,
// "21 November 2025".
export function dayLabel(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const ago = daysAgo(ms, now);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago > 1 && ago < 7) return WEEKDAYS[d.getDay()];
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? date : `${date} ${d.getFullYear()}`;
}

// "14:05": under a day heading the date is already said.
export function timeOfDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── The list ───────────────────────────────────────────────────────────────────────────────

// One row of the list: a day heading, or a conversation with the time to show next to it and
// whether a line separates it from the next one.
export type ListItem = { kind: 'heading'; key: string; title: string } | { kind: 'thread'; key: string; thread: ThreadSummary; time: string; divider: boolean };

// Snoozed is ordered by when each conversation comes back, so days of the last message would be
// all over the place there.
export function groupsByDay(view: View): boolean {
  return view !== 'snoozed';
}

// The conversations with a heading above each day's. Days only go back in time: a conversation
// out of order (Sent is ordered by what you sent, not by the last reply) stays under the heading
// it's listed in and shows its date instead of a time. Without `byDay` there are no headings.
export function listItems(threads: ThreadSummary[], byDay = true, now = new Date()): ListItem[] {
  const items: ListItem[] = [];
  let day: number | null = null;
  for (const thread of threads) {
    const ago = daysAgo(thread.lastMessageAt, now);
    if (byDay && (day === null || ago > day)) {
      day = ago;
      items.push({ kind: 'heading', key: `day:${ago}`, title: dayLabel(thread.lastMessageAt, now) });
    }
    const last = items[items.length - 1];
    if (last?.kind === 'thread') last.divider = true;
    items.push({ kind: 'thread', key: `thread:${thread.id}`, thread, time: byDay && ago === day ? timeOfDay(thread.lastMessageAt) : shortDate(thread.lastMessageAt, now), divider: false });
  }
  return items;
}

// ── Words ──────────────────────────────────────────────────────────────────────────────────

// "3 unread", or "50+ unread" when older mail isn't loaded yet. Nothing when all is read.
export function unreadLabel(threads: ThreadSummary[], more = false): string {
  const count = threads.reduce((n, t) => n + (t.unreadCount > 0 ? 1 : 0), 0);
  return count ? `${count}${more ? '+' : ''} unread` : '';
}

// The mailbox the list shows: its address, or "All inboxes". With a single mailbox, all of them
// is that one.
export function mailboxLabel(mailbox: number | 'all', boxes: Pick<Mailbox, 'id' | 'address'>[] | undefined): string {
  const one = mailbox === 'all' ? (boxes?.length === 1 ? boxes[0] : undefined) : boxes?.find((b) => b.id === mailbox);
  return one?.address ?? 'All inboxes';
}

// The line under the title: "All inboxes · 3 unread", or for a search "“invoice” · All inboxes".
export function listCaption(parts: { mailbox: string; unread?: string; search?: string }): string {
  return [parts.search ? `“${parts.search}”` : '', parts.mailbox, parts.search ? '' : (parts.unread ?? '')].filter(Boolean).join(' · ');
}

// What an empty view says.
export function emptyMessage(view: View): { title: string; text: string } {
  switch (view) {
    case 'inbox':
      return { title: "You're all caught up", text: 'New mail shows up here.' };
    case 'starred':
      return { title: 'No starred conversations', text: 'Star what matters to find it here.' };
    case 'snoozed':
      return { title: 'Nothing snoozed', text: 'Snoozed conversations wait here until they come back.' };
    case 'sent':
      return { title: 'Nothing sent yet', text: 'Mail you send shows up here.' };
    case 'drafts':
      return { title: 'No drafts', text: 'Mail you start and leave unsent is kept here.' };
    case 'archive':
      return { title: 'The archive is empty', text: 'Archived conversations are kept here.' };
    case 'spam':
      return { title: 'No spam', text: 'Mail that looks like spam lands here.' };
    case 'trash':
      return { title: 'The trash is empty', text: 'Deleted conversations show up here.' };
    default:
      return { title: 'No mail', text: 'Nothing here yet.' };
  }
}

// What a filter that hides everything says: "No unread conversations here".
export function filteredEmptyTitle(filters: readonly QuickFilter[]): string {
  if (filters.length !== 1) return 'Nothing matches these filters';
  if (filters[0] === 'unread') return 'No unread conversations here';
  if (filters[0] === 'attachments') return 'No conversations with attachments here';
  return 'No starred conversations here';
}

export function noResultsTitle(query: string): string {
  return `No results for “${query}”`;
}
