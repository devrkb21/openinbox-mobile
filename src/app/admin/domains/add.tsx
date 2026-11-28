// Adds a domain from the zones the Cloudflare token can see, then runs its setup steps while the
// person watches: the web app's "Add a domain" dialog.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, Stack, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { addDomain, inspectZone, listZones, runDomainSetup, type DomainSetupStep, type Zone } from '@/api/admin-system';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Badge, Row, Section } from '@/components/Rows';
import { Button, Centered, ErrorText } from '@/components/ui';
import { errorText, zoneNote } from '@/lib/admin-system';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { SetupSteps } from './[id]';

export default function AddDomainScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Add a domain' }} />
      <AdminGate>
        <AddDomain />
      </AdminGate>
    </>
  );
}

function AddDomain() {
  const t = useTheme();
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

  if (steps) {
    const name = zone?.name ?? 'the domain';
    return (
      <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.page}>
        <View style={styles.head}>
          <Text style={[styles.title, { color: t.text }]}>{done ? `${zone?.name ?? 'The domain'} is ready` : `Setting up ${name}`}</Text>
          <Text style={[styles.text, { color: t.muted }]}>
            {done ? 'Mail for this domain now arrives in OpenInbox. Create inboxes for it on the Inboxes page.' : 'Keep this open. It takes about 30 seconds.'}
          </Text>
        </View>
        <Section>
          <SetupSteps steps={steps} running={busy} />
        </Section>
        {error ? (
          <View style={styles.gap}>
            <ErrorText>{`Setup stopped${error.step ? ` at “${error.step}”` : ''}. ${error.message}`}</ErrorText>
            {domainId ? <Button title="Retry" kind="secondary" loading={busy} onPress={() => void setup(domainId)} /> : null}
          </View>
        ) : null}
        <Button title={done ? 'Done' : 'Close'} kind={done ? 'primary' : 'secondary'} disabled={busy} onPress={leave} />
      </ScrollView>
    );
  }

  if (zones.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (zones.error) {
    // Without a Cloudflare token there is nothing to pick from, and the token is set on the web.
    const webOnly = zones.error instanceof ApiError && (zones.error.code === 'no_cf_token' || zones.error.code === 'web_only');
    return (
      <Centered>
        <ErrorText>{errorText(zones.error, "The domains in your Cloudflare accounts couldn't be loaded.")}</ErrorText>
        {webOnly ? <Text style={[styles.text, { color: t.muted, textAlign: 'center' }]}>Do this in OpenInbox on the web.</Text> : null}
        <Button title="Try again" kind="secondary" onPress={() => void zones.refetch()} />
      </Centered>
    );
  }

  if (!available.length) {
    const blocked = all.filter((z) => !z.connected);
    return (
      <Centered>
        <Text style={[styles.title, { color: t.text, textAlign: 'center' }]}>No more domains</Text>
        <Text style={[styles.text, { color: t.muted, textAlign: 'center' }]}>
          {blocked.length
            ? `The Cloudflare token can't manage ${blocked.map((z) => z.name).join(', ')}. Add ${blocked.length === 1 ? 'it' : 'them'} to the token's zone resources in Cloudflare, then come back.`
            : 'Every zone the Cloudflare token can see is already connected. Add a new domain to Cloudflare first, then come back.'}
        </Text>
      </Centered>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.page}>
      <Text style={[styles.text, { color: t.muted, paddingHorizontal: 4 }]}>
        Pick one of the zones the Cloudflare token can see. OpenInbox turns on Email Routing, routes its mail here and adds DMARC if it&apos;s missing.
      </Text>
      {error ? <ErrorText>{error.message}</ErrorText> : null}
      <Section title="Zones">
        {all.map((z, i) => {
          const on = z.id === zoneId;
          const off = z.connected || z.usable === false;
          return (
            <Row
              key={z.id}
              first={i === 0}
              label={z.name}
              detail={zoneNote(z, on, mx, on && inspection.isFetching && !mx)}
              right={
                <View style={styles.right}>
                  {z.account ? <Badge label={z.account} /> : null}
                  {on && mx?.mxState === 'other' ? <Badge label="MX elsewhere" tone="warn" /> : null}
                  {!off ? <View accessibilityLabel={on ? 'Selected' : undefined} style={[styles.radio, { borderColor: on ? t.primary : t.faint, borderWidth: on ? 6 : 1.5 }]} /> : null}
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
            <Row key={r.host} first={i === 0} label={r.host} detail={`MX, priority ${r.priority ?? '–'}`} />
          ))}
          <Row label="Replace them and move this domain's mail to OpenInbox" right={<Switch value={replaceMx} onValueChange={setReplaceMx} accessibilityLabel="Replace the MX records" />} />
        </Section>
      ) : null}

      {mx?.relayed ? (
        <Text style={[styles.text, { color: t.muted, paddingHorizontal: 4 }]}>
          {mx.name} is in your “{mx.account?.name}” Cloudflare account. Email Routing there can only hand mail to a Worker in the same account, so OpenInbox installs a small relay Worker in it that passes each message here.
        </Text>
      ) : null}
      {mx?.conflicts.length ? (
        <Text style={[styles.text, { color: t.muted, paddingHorizontal: 4 }]}>
          {mx.conflicts.map((c) => c.address).join(', ')} have their own routing rules and will bypass OpenInbox until disabled.
        </Text>
      ) : null}
      {inspection.error ? <ErrorText>{errorText(inspection.error)}</ErrorText> : null}

      <Button title={`Set up ${zone?.name ?? 'domain'}`} loading={busy} disabled={!zoneId || (mx?.mxState === 'other' && !replaceMx)} onPress={() => void add()} />
      <Text style={[styles.note, { color: t.faint }]}>You can re-run or repair setup from the domain at any time.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' },
  head: { gap: 6, paddingHorizontal: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  text: { fontSize: 14, lineHeight: 20 },
  note: { fontSize: 12.5, lineHeight: 17, paddingHorizontal: 4 },
  gap: { gap: 10 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '50%' },
  radio: { width: 20, height: 20, borderRadius: 10 },
});
