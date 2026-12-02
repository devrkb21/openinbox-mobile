// What the mail list's quick actions (swipe, star, select) do to the lists already loaded, so a
// change shows before the server answers. Kept apart from React so it can be tested.
import type { InfiniteData } from '@tanstack/react-query';
import type { ThreadAction, ThreadPage, ThreadSummary, View } from '@/api/types';

// A view's list (pages loaded so far), or search results.
export type ThreadPages = InfiniteData<ThreadPage, string | null>;
export type ThreadData = ThreadPages | ThreadSummary[];

export type MoveAction = 'archive' | 'inbox' | 'trash';

// One request to the server: snooze needs `until`.
export interface Move {
  action: ThreadAction;
  ids: number[];
  until?: number;
}

// A row taken out of a list, and where it was, to put it back on Undo.
export interface Taken {
  page: number;
  index: number;
  thread: ThreadSummary;
}

// The folder each moving action puts a conversation in. Moving also ends a snooze (server side).
const FOLDER_OF: Partial<Record<ThreadAction, string>> = { archive: 'archive', inbox: 'inbox', spam: 'spam', notspam: 'inbox', trash: 'trash' };

// Archive, except in the archive, spam and trash, where conversations go back to the inbox. By
// view rather than by each conversation's folder: what you write starts out in the archive, so
// Sent would otherwise offer to move it to the inbox.
export function moveAction(view: View): 'archive' | 'inbox' {
  return view === 'archive' || view === 'spam' || view === 'trash' ? 'inbox' : 'archive';
}

// What a swipe can be set to do (Settings), and what that comes to for one conversation in a view.
export type SwipeChoice = 'archive' | 'trash' | 'read' | 'star' | 'none';
export type SwipeAction = MoveAction | 'read' | 'unread' | 'star' | 'unstar';

export const SWIPE_CHOICES: { value: SwipeChoice; label: string }[] = [
  { value: 'archive', label: 'Archive' },
  { value: 'trash', label: 'Delete' },
  { value: 'read', label: 'Mark read or unread' },
  { value: 'star', label: 'Star' },
  { value: 'none', label: 'Nothing' },
];

export function swipeAction(choice: SwipeChoice, view: View, thread: { unreadCount: number; starred: boolean }): SwipeAction | null {
  switch (choice) {
    case 'archive':
      return moveAction(view);
    case 'trash':
      return canTrash(view) ? 'trash' : null;
    case 'read':
      return thread.unreadCount > 0 ? 'read' : 'unread';
    case 'star':
      return thread.starred ? 'unstar' : 'star';
    default:
      return null;
  }
}

// Deleting moves to the trash, so the trash has no Delete.
export function canTrash(view: View): boolean {
  return view !== 'trash';
}

// Whether a conversation drops out of a view after an action, following the server's view
// filters. Search results behave as All mail: everything but spam and trash. Read, unread and
// star changes keep the row; an unstarred one leaves Starred on the next refresh, as on the web.
export function leavesView(view: View, action: ThreadAction): boolean {
  const folder = FOLDER_OF[action];
  if (!folder) return false;
  switch (view) {
    case 'inbox':
    case 'archive':
    case 'spam':
    case 'trash':
      return folder !== view;
    case 'starred':
      return folder === 'trash';
    case 'allmail':
      return folder === 'spam' || folder === 'trash';
    case 'snoozed':
      return true;
    default:
      // Sent and Drafts don't depend on the folder.
      return false;
  }
}

// A conversation as it looks after an action.
export function applyAction(t: ThreadSummary, action: ThreadAction): ThreadSummary {
  if (action === 'read') return { ...t, unreadCount: 0 };
  if (action === 'unread') return { ...t, unreadCount: Math.max(1, t.unreadCount) };
  if (action === 'star' || action === 'unstar') return { ...t, starred: action === 'star' };
  const folder = FOLDER_OF[action];
  return folder ? { ...t, folder, snoozedUntil: null } : t;
}

// Applies an action to one list: rows that leave the view go, the others are updated.
export function updateThreads<T extends ThreadData>(data: T | undefined, view: View, ids: number[], action: ThreadAction): T | undefined {
  if (!data) return data;
  const hit = new Set(ids);
  const leaves = leavesView(view, action);
  return withPages(
    data,
    pagesOf(data).map((p) => p.flatMap((t) => (!hit.has(t.id) ? [t] : leaves ? [] : [applyAction(t, action)]))),
  );
}

// Where the given conversations are in a list.
export function findThreads(data: ThreadData | undefined, ids: number[]): Taken[] {
  if (!data) return [];
  const hit = new Set(ids);
  return pagesOf(data).flatMap((p, page) => p.flatMap((thread, index) => (hit.has(thread.id) ? [{ page, index, thread }] : [])));
}

// Puts taken rows back where they were, unless a refresh already brought them back.
export function putBack<T extends ThreadData>(data: T | undefined, taken: Taken[]): T | undefined {
  if (!data || !taken.length) return data;
  const pages = pagesOf(data).map((p) => [...p]);
  if (!pages.length) return data;
  const present = new Set(pages.flat().map((t) => t.id));
  // In order, so each row lands at its old index.
  for (const { page, index, thread } of [...taken].sort((a, b) => a.page - b.page || a.index - b.index)) {
    if (present.has(thread.id)) continue;
    const target = pages[Math.min(page, pages.length - 1)];
    target.splice(Math.min(index, target.length), 0, thread);
    present.add(thread.id);
  }
  return withPages(data, pages);
}

// What puts moved conversations back where they were: one request per folder they came from. A
// snoozed one is snoozed again until the same time, since moving it ended the snooze.
export function undoMoves(threads: ThreadSummary[], now = Date.now()): Move[] {
  const groups = new Map<string, Move>();
  for (const t of threads) {
    const snoozed = t.snoozedUntil && t.snoozedUntil > now ? t.snoozedUntil : undefined;
    const action: ThreadAction = snoozed ? 'snooze' : t.folder === 'archive' || t.folder === 'spam' || t.folder === 'trash' ? t.folder : 'inbox';
    const key = `${action}:${snoozed ?? ''}`;
    const group = groups.get(key) ?? { action, ids: [], ...(snoozed ? { until: snoozed } : {}) };
    group.ids.push(t.id);
    groups.set(key, group);
  }
  return [...groups.values()];
}

// "Conversation archived", "3 conversations moved to the trash".
export function movedMessage(action: MoveAction, count: number): string {
  const what = action === 'archive' ? 'archived' : action === 'inbox' ? 'moved to the inbox' : 'moved to the trash';
  return count === 1 ? `Conversation ${what}` : `${count} conversations ${what}`;
}

function pagesOf(data: ThreadData): ThreadSummary[][] {
  return Array.isArray(data) ? [data] : data.pages.map((p) => p.threads);
}

function withPages<T extends ThreadData>(data: T, pages: ThreadSummary[][]): T {
  const d: ThreadData = data;
  return (Array.isArray(d) ? pages[0] : { ...d, pages: d.pages.map((p, i) => ({ ...p, threads: pages[i] })) }) as T;
}
