// Gives every connected server this phone's push token, or takes it back (null).
import { ApiError, InboxApi } from '@/api/client';
import { accountToken, type Account } from './accounts';

export interface PushSyncResult {
  // Servers that now have the token (or no longer do).
  done: number;
  // Accounts that can't get alerts: connected with an API key made by hand, or a server without
  // alerts for phones.
  unsupported: Account[];
  // Servers that couldn't be reached; tried again the next time the app opens.
  failed: Account[];
}

export async function syncPushToken(accounts: Account[], token: string | null): Promise<PushSyncResult> {
  const result: PushSyncResult = { done: 0, unsupported: [], failed: [] };
  await Promise.all(
    accounts.map(async (a) => {
      const key = await accountToken(a.id);
      if (!key) return;
      try {
        await new InboxApi(a.server, key).setPushToken(token);
        result.done++;
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) result.unsupported.push(a);
        // 401: the phone was disconnected; the mail screens say so.
        else if (!(e instanceof ApiError && e.status === 401)) result.failed.push(a);
      }
    }),
  );
  return result;
}
