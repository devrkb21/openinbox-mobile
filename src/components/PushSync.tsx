// Keeps new-mail alerts working: registers this phone with each connected server while alerts are
// on, and opens the right conversation, on the right account, when an alert is tapped.
import { useEffect, useRef } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAccounts } from '@/accounts/AccountProvider';
import { syncPushToken } from '@/accounts/push-sync';
import { getPushToken, listenForAlerts, pushSupported, showAlertsInApp } from '@/lib/push';
import { alertTarget } from '@/lib/push-target';
import { useSettings } from '@/lib/settings';

export function PushSync() {
  const { accounts, active, ready, switchTo } = useAccounts();
  const { settings, loaded, update } = useSettings();
  const asking = useRef(false);

  // Right after the first account is connected, ask for notifications once: a mail app is
  // expected to, and few people would find the switch in Settings. Saying no is remembered.
  useEffect(() => {
    if (!loaded || !ready || !accounts.length || settings.notificationsAsked || settings.notifications || asking.current || !pushSupported()) return;
    asking.current = true;
    getPushToken()
      .then(() => update({ notifications: true, notificationsAsked: true }))
      .catch(() => update({ notificationsAsked: true }));
  }, [loaded, ready, accounts.length, settings.notificationsAsked, settings.notifications, update]);
  const qc = useQueryClient();
  const on = settings.notifications;

  useEffect(() => {
    void showAlertsInApp();
  }, []);

  // On every start, and when an account is added: a token can change, and a new server needs it.
  useEffect(() => {
    if (!ready || !on || !accounts.length || !pushSupported()) return;
    let cancelled = false;
    getPushToken()
      .then((token) => (cancelled ? undefined : syncPushToken(accounts, token)))
      // Permission was taken away in the phone's settings: Settings shows that.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ready, on, accounts]);

  useEffect(() => {
    if (!ready) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    const open = async (data: Record<string, unknown>) => {
      const target = alertTarget(accounts, data);
      if (!target) return;
      if (target.accountId !== active?.id) await switchTo(target.accountId);
      router.push({ pathname: '/thread/[id]', params: { id: String(target.threadId) } });
    };
    void listenForAlerts(
      (data) => void open(data),
      () => void qc.invalidateQueries({ queryKey: ['threads'] }),
    ).then((sub) => {
      if (cancelled) sub.remove();
      else stop = sub.remove;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [ready, accounts, active?.id, switchTo, qc]);

  return null;
}
