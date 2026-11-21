// The web build (used while developing) has no keychain: localStorage stands in for it.
export async function secureGet(key: string): Promise<string | null> {
  return globalThis.localStorage?.getItem(key) ?? null;
}

export async function secureSet(key: string, value: string): Promise<void> {
  globalThis.localStorage?.setItem(key, value);
}

export async function secureDelete(key: string): Promise<void> {
  globalThis.localStorage?.removeItem(key);
}
