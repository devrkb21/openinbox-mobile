// Adds a domain from the zones the Cloudflare token can see, then runs its setup steps while the
// person watches: the web app's "Add a domain" dialog.
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Circle, CircleCheck, Globe, RotateCw, Server } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import { addDomain, inspectZone, listZones, runDomainSetup, type DomainSetupStep, type Zone } from '@/api/admin-system';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Row, Section } from '@/components/Rows';
import { errorText, zoneNote } from '@/lib/admin-system';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Badge, Button, EmptyState, ErrorState, Icon, radius, Skeleton, space, Switch, Txt } from '@/ui';
import { SetupSteps } from './[id]';

export default function AddDomainScreen() {
  return (
    <AdminGate>
      <AddDomain />
    </AdminGate>
  );
}

function AddDomain() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { api, active } = useAccounts();
  const acct = active?.id;
  const zones = useQuery({ queryKey: ['admin', acct, 'zones'], queryFn: () => listZones(api!), enabled: !!api, retry: false });
  const [picked, setPicked] = useState<string | null>(null);
  const [replaceMx, setReplaceMx] = useState(false);
  const [domainId, setDomainId] = useState<number | null>(null);
  const [steps, setSteps] = useState<DomainSetupStep[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<{ message: string; step?: string } | null>(null);
  // Setup asks the server for a while; it stops when the screen goes away.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const all = zones.data ?? [];
  const available = all.filter((z) => !z.connected && z.usable !== false);
  // The first zone that can be added, until another is picked.
  const zoneId = picked ?? available[0]?.id ?? null;
  const zone = all.find((z) => z.id === zoneId);
  const inspection = useQuery({
    queryKey: ['admin', acct, 'zone', zoneId],
    queryFn: () => inspectZone(api!, zoneId!),
    enabled: !!api && !!zoneId && !steps,
    retry: false,
  });
  const mx = inspection.data?.zoneId === zoneId ? inspection.data : undefined;

  const refreshAll = () =>
    Promise.all([['domains'], ['zones'], ['domains-auto'], ['overview']].map((k) => qc.invalidateQueries({ queryKey: ['admin', acct, ...k] })));

  const setup = async (id: number) => {
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const r = await runDomainSetup(api, id, (s) => alive.current && setSteps(s), { cancelled: () => !alive.current });
      if (r.cancelled || !alive.current) return;
      if (r.done) {
        haptics.success();
        setDone(true);
      } else if (r.error) {
        haptics.warning();
        setError({ message: r.error, step: r.step });
      }
    } catch (e) {
      haptics.warning();
      if (alive.current) setError({ message: errorText(e) });
    } finally {
      if (alive.current) setBusy(false);
      await refreshAll().catch(() => undefined);
    }
  };

  const add = async () => {
    if (!api || !zoneId) return;
    haptics.tap();
    setBusy(true);
    setError(null);
    try {
      const { id } = await addDomain(api, zoneId, replaceMx);
      setDomainId(id);
      await setup(id);
    } catch (e) {
      haptics.warning();
      setError({ message: errorText(e) });
      setBusy(false);
    }
  };

  const pick = (z: Zone) => {
    haptics.select();
    setPicked(z.id);
    setReplaceMx(false);
    setError(null);
  };

  const leave = () => {
    if (done && domainId) router.replace(`/admin/domains/${domainId}` as Href);
    else if (router.canGoBack()) router.back();
    else router.replace('/admin/domains' as Href);
  };

  const page = [styles.page, { paddingBottom: space.xxxl + insets.bottom }];

  if (steps) {
    const name = zone?.name ?? 'the domain';
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Add a domain" />
        <ScrollView contentContainerStyle={page}>
          <View style={styles.head}>
            <Txt variant="title" accessibilityRole="header">
              {done ? `${zone?.name ?? 'The domain'} is ready` : `Setting up ${name}`}
            </Txt>
            <Txt variant="callout" color={t.muted}>
              {done ? 'Mail for this domain now arrives in OpenInbox. Create inboxes for it on the Inboxes page.' : 'Keep this open. It takes about 30 seconds.'}
            </Txt>
          </View>
          <Section>
            <SetupSteps steps={steps} running={busy} />
          </Section>
          {error ? (
            <View style={{ gap: space.md }}>
              <Txt accessibilityRole="alert" variant="callout" color={t.danger} style={styles.text}>
                {`Setup stopped${error.step ? ` at “${error.step}”` : ''}. ${error.message}`}
              </Txt>
              {domainId ? <Button title="Retry" kind="secondary" icon={RotateCw} loading={busy} onPress={() => void setup(domainId)} /> : null}
            </View>
          ) : null}
          <Button title={done ? 'Done' : 'Close'} kind={done ? 'primary' : 'secondary'} disabled={busy} onPress={leave} />
        </ScrollView>
      </View>
    );
  }

  if (zones.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Add a domain" />
        <View accessibilityLabel="Loading" style={styles.page}>
          <View style={styles.text}>
            <Skeleton width="90%" />
          </View>
          <View style={[styles.block, { backgroundColor: t.surface }]}>
            {Array.from({ length: 4 }, (_, i) => (
              <View key={i} style={styles.skeletonRow}>
                <Skeleton width={32} height={32} round={9} />
                <View style={{ flex: 1 }}>
                  <Skeleton width={i % 2 ? '45%' : '55%'} height={13} />
                </View>
                <Skeleton width={22} height={22} round={11} />
              </View>
            ))}
          </View>
        </View>
      </View>
    );
  }
  if (zones.error) {
    // Without a Cloudflare token there is nothing to pick from, and the token is set on the web.
    const webOnly = zones.error instanceof ApiError && (zones.error.code === 'no_cf_token' || zones.error.code === 'web_only');
    const message = errorText(zones.error, "The domains in your Cloudflare accounts couldn't be loaded.");
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Add a domain" />
        <View style={styles.center}>
          <ErrorState message={webOnly ? `${message}\n\nDo this in OpenInbox on the web.` : message} onRetry={() => void zones.refetch()} />
        </View>
      </View>
    );
  }

  if (!available.length) {
    const blocked = all.filter((z) => !z.connected);
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Add a domain" />
        <View style={styles.center}>
          <EmptyState
            icon={Globe}
            title="No more domains"
            text={
              blocked.length
                ? `The Cloudflare token can't manage ${blocked.map((z) => z.name).join(', ')}. Add ${blocked.length === 1 ? 'it' : 'them'} to the token's zone resources in Cloudflare, then come back.`
                : 'Every zone the Cloudflare token can see is already connected. Add a new domain to Cloudflare first, then come back.'
            }
          />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title="Add a domain" />
      <ScrollView contentContainerStyle={page}>
        <Txt variant="callout" color={t.muted} style={styles.text}>
          Pick one of the zones the Cloudflare token can see. OpenInbox turns on Email Routing, routes its mail here and adds DMARC if it&apos;s missing.
        </Txt>
        {error ? (
          <Txt accessibilityRole="alert" variant="callout" color={t.danger} style={styles.text}>
            {error.message}
          </Txt>
        ) : null}
        <Section title="Zones">
          {all.map((z, i) => {
            const on = z.id === zoneId;
            const off = z.connected || z.usable === false;
            return (
              <Row
                key={z.id}
                first={i === 0}
                icon={Globe}
                iconColor={off ? t.faint : t.primary}
                label={z.name}
                detail={zoneNote(z, on, mx, on && inspection.isFetching && !mx)}
                right={
                  <View style={styles.right}>
                    {z.account ? <Badge label={z.account} /> : null}
                    {on && mx?.mxState === 'other' ? <Badge label="MX elsewhere" tone="warn" /> : null}
                    {!off ? (
                      <View accessible={on} accessibilityLabel={on ? 'Selected' : undefined}>
                        <Icon icon={on ? CircleCheck : Circle} size={22} color={on ? t.primary : t.faint} strokeWidth={on ? 2.25 : 1.75} />
                      </View>
                    ) : null}
                  </View>
                }
                onPress={off || busy ? undefined : () => pick(z)}
              />
            );
          })}
        </Section>

        {mx?.mxState === 'other' ? (
          <Section title="This domain receives mail elsewhere" note="Mail keeps going there until you replace these MX records.">
            {mx.mx.map((r, i) => (
              <Row key={r.host} first={i === 0} icon={Server} iconColor={t.muted} label={r.host} detail={`MX, priority ${r.priority ?? '–'}`} />
            ))}
            <Row label="Replace them and move this domain's mail to OpenInbox" right={<Switch value={replaceMx} onChange={setReplaceMx} label="Replace the MX records" />} />
          </Section>
        ) : null}

        {mx?.relayed ? (
          <Txt variant="callout" color={t.muted} style={styles.text}>
            {mx.name} is in your “{mx.account?.name}” Cloudflare account. Email Routing there can only hand mail to a Worker in the same account, so OpenInbox installs a small relay Worker in it that passes each message here.
          </Txt>
        ) : null}
        {mx?.conflicts.length ? (
          <Txt variant="callout" color={t.muted} style={styles.text}>
            {mx.conflicts.map((c) => c.address).join(', ')} have their own routing rules and will bypass OpenInbox until disabled.
          </Txt>
        ) : null}
        {inspection.error ? (
          <Txt accessibilityRole="alert" variant="callout" color={t.danger} style={styles.text}>
            {errorText(inspection.error)}
          </Txt>
        ) : null}

        <View style={{ gap: space.sm }}>
          <Button title={`Set up ${zone?.name ?? 'domain'}`} loading={busy} disabled={!zoneId || (mx?.mxState === 'other' && !replaceMx)} onPress={() => void add()} />
          <Txt variant="caption" color={t.faint} align="center">
            You can re-run or repair setup from the domain at any time.
          </Txt>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 720, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  head: { gap: 6, paddingHorizontal: space.xs },
  text: { paddingHorizontal: space.xs },
  right: { flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: '50%' },
  block: { borderRadius: radius.lg, overflow: 'hidden' },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, minHeight: 54 },
});
