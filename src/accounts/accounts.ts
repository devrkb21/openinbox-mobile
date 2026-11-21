// The accounts on this phone: one per user per OpenInbox server.
import { secureDelete, secureGet, secureSet } from './storage';

export interface Account {
  // "<server>#<user id>", so the same person on two servers is two accounts.
  id: string;
  server: string;
  userId: number;
  email: string;
  name: string;
}

const LIST = 'openinbox.accounts';
const ACTIVE = 'openinbox.active';
// SecureStore keys allow only letters, digits and ".-_".
const tokenKey = (id: string) => `openinbox.token.${id.replace(/[^A-Za-z0-9._-]/g, '_')}`;

export async function loadAccounts(): Promise<{ accounts: Account[]; activeId: string | null }> {
  const raw = await secureGet(LIST);
  let accounts: Account[] = [];
  try {
    accounts = raw ? (JSON.parse(raw) as Account[]) : [];
  } catch {
    accounts = [];
  }
  const active = await secureGet(ACTIVE);
  return { accounts, activeId: accounts.some((a) => a.id === active) ? active : (accounts[0]?.id ?? null) };
}

export async function saveAccount(account: Account, token: string, all: Account[]): Promise<Account[]> {
  const next = [...all.filter((a) => a.id !== account.id), account];
  await secureSet(tokenKey(account.id), token);
  await secureSet(LIST, JSON.stringify(next));
  await secureSet(ACTIVE, account.id);
  return next;
}

export async function forgetAccount(id: string, all: Account[]): Promise<Account[]> {
  const next = all.filter((a) => a.id !== id);
  await secureDelete(tokenKey(id));
  await secureSet(LIST, JSON.stringify(next));
  return next;
}

export const accountToken = (id: string) => secureGet(tokenKey(id));
export const rememberActive = (id: string) => secureSet(ACTIVE, id);
