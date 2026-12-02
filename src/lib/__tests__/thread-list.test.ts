import type { ThreadSummary } from '@/api/types';
import { swipeAction } from '../thread-list';
import {
  applyAction,
  canTrash,
  findThreads,
  leavesView,
  moveAction,
  movedMessage,
  putBack,
  undoMoves,
  updateThreads,
  type ThreadPages,
} from '../thread-list';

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

function pages(...ids: number[][]): ThreadPages {
  return { pages: ids.map((p) => ({ threads: p.map((id) => thread(id)), nextCursor: null })), pageParams: ids.map(() => null) };
}

const idsOf = (data: ThreadPages | undefined) => data?.pages.map((p) => p.threads.map((t) => t.id));

describe('thread list actions', () => {
  it('archives, and brings back to the inbox from the archive, spam and trash', () => {
    expect(moveAction('inbox')).toBe('archive');
    expect(moveAction('starred')).toBe('archive');
    expect(moveAction('sent')).toBe('archive');
    expect(moveAction('allmail')).toBe('archive');
    expect(moveAction('archive')).toBe('inbox');
    expect(moveAction('spam')).toBe('inbox');
    expect(moveAction('trash')).toBe('inbox');
  });

  it('does not delete from the trash', () => {
    expect(canTrash('inbox')).toBe(true);
    expect(canTrash('spam')).toBe(true);
    expect(canTrash('trash')).toBe(false);
  });

  it('knows which views a moved conversation leaves', () => {
    expect(leavesView('inbox', 'archive')).toBe(true);
    expect(leavesView('inbox', 'trash')).toBe(true);
    expect(leavesView('archive', 'inbox')).toBe(true);
    expect(leavesView('archive', 'archive')).toBe(false);
    expect(leavesView('spam', 'inbox')).toBe(true);
    expect(leavesView('trash', 'inbox')).toBe(true);
    // Starred keeps archived conversations; Sent and Drafts keep everything.
    expect(leavesView('starred', 'archive')).toBe(false);
    expect(leavesView('starred', 'trash')).toBe(true);
    expect(leavesView('sent', 'trash')).toBe(false);
    expect(leavesView('drafts', 'archive')).toBe(false);
    // Moving ends a snooze.
    expect(leavesView('snoozed', 'archive')).toBe(true);
    // Search results are All mail: archived ones still match, deleted ones don't.
    expect(leavesView('allmail', 'archive')).toBe(false);
    expect(leavesView('allmail', 'trash')).toBe(true);
    // Read state and stars never remove a row at once.
    expect(leavesView('inbox', 'read')).toBe(false);
    expect(leavesView('starred', 'unstar')).toBe(false);
  });

  it('updates a conversation for an action', () => {
    expect(applyAction(thread(1, { unreadCount: 2 }), 'read').unreadCount).toBe(0);
    expect(applyAction(thread(1), 'unread').unreadCount).toBe(1);
    expect(applyAction(thread(1, { unreadCount: 3 }), 'unread').unreadCount).toBe(3);
    expect(applyAction(thread(1), 'star').starred).toBe(true);
    expect(applyAction(thread(1, { starred: true }), 'unstar').starred).toBe(false);
    expect(applyAction(thread(1, { snoozedUntil: 5 }), 'archive')).toMatchObject({ folder: 'archive', snoozedUntil: null });
  });

  it('removes rows that leave the view and updates the others', () => {
    const data = pages([1, 2, 3], [4, 5]);
    expect(idsOf(updateThreads(data, 'inbox', [2, 4], 'archive'))).toEqual([[1, 3], [5]]);
    const starred = updateThreads(data, 'starred', [2], 'archive');
    expect(idsOf(starred)).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(starred?.pages[0].threads[1].folder).toBe('archive');
    expect(updateThreads(data, 'inbox', [1], 'star')?.pages[0].threads[0].starred).toBe(true);
    // The original is left alone.
    expect(idsOf(data)).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(updateThreads(undefined, 'inbox', [1], 'archive')).toBeUndefined();
  });

  it('updates search results too', () => {
    const results = [thread(1), thread(2)];
    expect(updateThreads(results, 'allmail', [1], 'trash')?.map((t) => t.id)).toEqual([2]);
    expect(updateThreads(results, 'allmail', [1], 'archive')?.[0].folder).toBe('archive');
  });

  it('puts rows back where they were on Undo', () => {
    const data = pages([1, 2, 3], [4, 5]);
    const taken = findThreads(data, [1, 3, 5]);
    expect(taken.map((x) => [x.page, x.index, x.thread.id])).toEqual([
      [0, 0, 1],
      [0, 2, 3],
      [1, 1, 5],
    ]);
    const without = updateThreads(data, 'inbox', [1, 3, 5], 'trash');
    expect(idsOf(putBack(without, taken))).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
  });

  it('does not put back a row twice, and copes with a shorter list', () => {
    const data = pages([1, 2, 3]);
    const taken = findThreads(data, [3]);
    expect(idsOf(putBack(data, taken))).toEqual([[1, 2, 3]]);
    expect(idsOf(putBack(pages([1]), taken))).toEqual([[1, 3]]);
    expect(putBack([thread(1)], findThreads([thread(1), thread(2)], [2]))?.map((t) => t.id)).toEqual([1, 2]);
  });

  it('undoes a move per folder, snoozing again what was snoozed', () => {
    const now = 1000;
    expect(
      undoMoves(
        [
          thread(1),
          thread(2, { folder: 'archive' }),
          thread(3),
          thread(4, { snoozedUntil: 5000 }),
          thread(5, { snoozedUntil: 500 }),
          thread(6, { folder: 'spam' }),
        ],
        now,
      ),
    ).toEqual([
      { action: 'inbox', ids: [1, 3, 5] },
      { action: 'archive', ids: [2] },
      { action: 'snooze', ids: [4], until: 5000 },
      { action: 'spam', ids: [6] },
    ]);
  });

  it('says what moved', () => {
    expect(movedMessage('archive', 1)).toBe('Conversation archived');
    expect(movedMessage('trash', 3)).toBe('3 conversations moved to the trash');
    expect(movedMessage('inbox', 2)).toBe('2 conversations moved to the inbox');
  });
});

describe('what a swipe is set to do', () => {
  const unread = { unreadCount: 2, starred: false };
  const readStarred = { unreadCount: 0, starred: true };
  it('follows the setting, the view and the conversation', () => {
    expect(swipeAction('archive', 'inbox', unread)).toBe('archive');
    expect(swipeAction('archive', 'archive', unread)).toBe('inbox');
    expect(swipeAction('trash', 'inbox', unread)).toBe('trash');
    expect(swipeAction('trash', 'trash', unread)).toBeNull();
    expect(swipeAction('read', 'inbox', unread)).toBe('read');
    expect(swipeAction('read', 'inbox', readStarred)).toBe('unread');
    expect(swipeAction('star', 'inbox', unread)).toBe('star');
    expect(swipeAction('star', 'inbox', readStarred)).toBe('unstar');
    expect(swipeAction('none', 'inbox', unread)).toBeNull();
  });
});
