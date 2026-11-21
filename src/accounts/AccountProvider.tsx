// The accounts on this phone and the API client of the one in use.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, InboxApi, normalizeServer } from '@/api/client';
import { accountToken, forgetAccount, loadAccounts, rememberActive, saveAccount, type Account } from './accounts';

interface AccountState {
  ready: boolean;
  accounts: Account[];
  active: Account | null;
  api: InboxApi | null;
  // The server turned the account in use away: the phone was disconnected in OpenInbox.
  disconnected: boolean;
  // Checks the token with the server, then keeps the account and makes it the one in use.
  connect: (server: string, token: string) => Promise<Account>;
  switchTo: (id: string) => Promise<void>;
  // Forgets the account on this phone only.
  remove: (id: string) => Promise<void>;
  // Disconnects this phone on the server too, then forgets the account. 'api_key' when the
  // account was connected with an API key made by hand, which keeps working. Throws when the
  // server can't be reached, so the person can choose to remove it from the phone only.
  removeAndDisconnect: (id: string) => Promise<'disconnected' | 'api_key'>;
}

const Ctx = createContext<AccountState | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [loaded, setLoaded] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  // The token of the account in use, read from secure storage when it changes.
  const [token, setToken] = useState<{ id: string; value: string | null } | null>(null);
  // Accounts whose token the server refused (401) since the app started.
  const [revoked, setRevoked] = useState<string[]>([]);

  useEffect(() => {
    loadAccounts().then(({ accounts: list, activeId: id }) => {
      setAccounts(list);
      setActiveId(id);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    accountToken(activeId).then((value) => {
      if (!cancelled) setToken({ id: activeId, value });
    });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const active = accounts.find((a) => a.id === activeId) ?? null;
  const api = useMemo(() => {
    if (!active || token?.id !== active.id || !token.value) return null;
    const id = active.id;
    return new InboxApi(active.server, token.value, undefined, () => setRevoked((r) => (r.includes(id) ? r : [...r, id])));
  }, [active, token]);
  const ready = loaded && (!active || token?.id === active.id);
  const disconnected = !!active && revoked.includes(active.id);

  const connect = useCallback(
    async (serverInput: string, token: string) => {
      const server = normalizeServer(serverInput);
      const me = await new InboxApi(server, token.trim()).me();
      const account: Account = { id: `${server}#${me.user.id}`, server, userId: me.user.id, email: me.user.email, name: me.user.name };
      const next = await saveAccount(account, token.trim(), accounts);
      qc.clear();
      setRevoked((r) => r.filter((x) => x !== account.id));
      setAccounts(next);
      setToken({ id: account.id, value: token.trim() });
      setActiveId(account.id);
      return account;
    },
    [accounts, qc],
  );

  const switchTo = useCallback(
    async (id: string) => {
      await rememberActive(id);
      qc.clear();
      setActiveId(id);
    },
    [qc],
  );

  const remove = useCallback(
    async (id: string) => {
      const next = await forgetAccount(id, accounts);
      qc.clear();
      setRevoked((r) => r.filter((x) => x !== id));
      setAccounts(next);
      if (id === activeId) {
        const fallback = next[0]?.id ?? null;
        if (fallback) await rememberActive(fallback);
        setActiveId(fallback);
      }
    },
    [accounts, activeId, qc],
  );

  const removeAndDisconnect = useCallback(
    async (id: string) => {
      const account = accounts.find((a) => a.id === id);
      const value = await accountToken(id);
      let outcome: 'disconnected' | 'api_key' = 'disconnected';
      if (account && value) {
        try {
          await new InboxApi(account.server, value).disconnectDevice();
        } catch (e) {
          // 401: already disconnected. 409: an API key made by hand. 404: a server without this.
          if (!(e instanceof ApiError) || ![401, 404, 409].includes(e.status)) throw e;
          if (e.status !== 401) outcome = 'api_key';
        }
      }
      await remove(id);
      return outcome;
    },
    [accounts, remove],
  );

  const value = useMemo<AccountState>(
    () => ({ ready, accounts, active, api, disconnected, connect, switchTo, remove, removeAndDisconnect }),
    [ready, accounts, active, api, disconnected, connect, switchTo, remove, removeAndDisconnect],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAccounts(): AccountState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAccounts needs an AccountProvider.');
  return v;
}

// The API client of the account in use. Screens behind sign-in only.
export function useApi(): InboxApi {
  const { api } = useAccounts();
  if (!api) throw new Error('No account is connected.');
  return api;
}
