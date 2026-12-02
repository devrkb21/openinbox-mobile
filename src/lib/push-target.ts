// Which account a new-mail alert is for. The server sends its address (when it has one set) and
// the user's id; an account's id here is "<server>#<user id>".
export interface AlertData {
  kind?: unknown;
  threadId?: unknown;
  userId?: unknown;
  server?: unknown;
}

export interface AlertTarget {
  accountId: string;
  threadId: number;
}

export function alertTarget(accounts: { id: string; server: string; userId: number }[], data: AlertData | null | undefined): AlertTarget | null {
  if (!data || data.kind !== 'mail') return null;
  const threadId = Number(data.threadId);
  const userId = Number(data.userId);
  if (!Number.isSafeInteger(threadId) || threadId <= 0 || !Number.isSafeInteger(userId)) return null;
  const server = typeof data.server === 'string' ? data.server.replace(/\/+$/, '') : null;
  const sameUser = accounts.filter((a) => a.userId === userId);
  // A server reached at another address than the one it reports still matches when only one
  // account has that user id.
  const account = (server && sameUser.find((a) => a.server === server)) || (sameUser.length === 1 ? sameUser[0] : null);
  return account ? { accountId: account.id, threadId } : null;
}
