// Who this phone is connected as, and whether it may manage the server: the person must be an
// admin (or the owner) and have allowed this phone admin access when connecting it.
import { useQuery } from '@tanstack/react-query';
import { useAccounts } from './AccountProvider';

export function useMe() {
  const { api, active } = useAccounts();
  const q = useQuery({ queryKey: ['me', active?.id], queryFn: () => api!.me(), enabled: !!api, staleTime: 5 * 60_000 });
  const role = q.data?.user.role;
  const isAdminRole = role === 'admin' || role === 'owner';
  return {
    me: q.data,
    loading: q.isLoading,
    error: q.error,
    // An admin whose phone may use the admin API.
    canAdmin: isAdminRole && !!q.data?.key.scopes.includes('admin'),
    // An admin whose phone was connected without admin access: reconnecting can add it.
    isAdminRole,
  };
}
