// Tells people when a newer version of the app is out. The app asks GitHub for the project's
// latest release at most twice a day; nothing about the person or their mail is sent. Publishing a
// version means tagging a GitHub release "v<version>" (docs/release.md).
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { useQuery } from '@tanstack/react-query';

const LATEST = 'https://api.github.com/repos/devrkb21/openinbox-mobile/releases/latest';
export const STORE_URL = 'https://play.google.com/store/apps/details?id=com.czbd.openinbox';

// "v1.2.0" → [1, 2, 0]; null for anything that isn't a version.
export function parseVersion(v: string | null | undefined): number[] | null {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec((v ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

export function isNewer(latest: string | null | undefined, current: string | null | undefined): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

async function latestVersion(): Promise<string | null> {
  const res = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) return null;
  const body = (await res.json()) as { tag_name?: string; prerelease?: boolean; draft?: boolean };
  return body.draft || body.prerelease || !body.tag_name ? null : body.tag_name.replace(/^v/, '');
}

// The newer version's number, or null when the app is up to date or the check couldn't be made.
export function useUpdate(): string | null {
  const current = Constants.expoConfig?.version;
  const q = useQuery({
    queryKey: ['app-update'],
    queryFn: latestVersion,
    enabled: Platform.OS !== 'web',
    staleTime: 12 * 60 * 60 * 1000,
    retry: false,
  });
  return q.data && isNewer(q.data, current) ? q.data : null;
}
