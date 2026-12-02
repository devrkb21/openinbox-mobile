// One domain: whether it receives and sends mail, its setup steps, its health checks, and what
// can be done about them (check again, re-run or repair setup, catch-all, sending provider,
// DMARC, the web app's own address, removing it). Mirrors a domain's card on the web app's
// Domains page; the sender logo needs a file and stays on the web.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Check, Circle, CircleCheck, CircleDot, CircleX, ExternalLink, Globe, HeartPulse, Inbox, Link2, Route, SearchX, Send, Shield, ShieldCheck, Signpost, Trash2, TriangleAlert, Wrench } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  attachAppDomain,
  checkDomain,
  deleteDomain,
  disableRule,
  enforceDmarc,
  listDomains,
  listMailboxes,
  listProviders,
  NO_DOMAIN_API,
  repairDomain,
  runDomainSetup,
  senderLogo,
  updateDomain,
  type DomainSetupStep,
  type RoutingConflict,
} from '@/api/admin-system';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Row, Section } from '@/components/Rows';
import { Sheet, type SheetOption } from '@/components/Sheet';
import { useToast } from '@/components/Toast';
import { domainState, errorText, HEALTH_BADGE, plural, receivingLabel, sendingLabel, sendingState, STEP_BADGE, stepStates, timeAgo, type StepState } from '@/lib/admin-system';
import { confirm, inform } from '@/lib/confirm';
import { haptics } from '@/lib/haptics';
import { useTheme, type Theme } from '@/lib/theme';
import { AppBar, Badge, Button, EmptyState, ErrorState, Field, Icon, radius, space, Txt, type LucideIcon } from '@/ui';

export default function DomainScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <AdminGate>
      <DomainDetail id={Number(id)} />
    </AdminGate>
  );
}

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/admin/domains' as Href);
}

const STEP_MARK: Record<StepState, { icon: LucideIcon; color: (t: Theme) => string }> = {
  done: { icon: CircleCheck, color: (t) => t.success },
  error: { icon: CircleX, color: (t) => t.danger },
  running: { icon: CircleDot, color: (t) => t.primary },
  waiting: { icon: Circle, color: (t) => t.faint },
};

const HEALTH_MARK = {
  ok: { icon: CircleCheck, color: (t: Theme) => t.success },
  warn: { icon: TriangleAlert, color: (t: Theme) => t.warning },
  error: { icon: CircleX, color: (t: Theme) => t.danger },
};

const MARK = 20;

// A domain's setup steps and how far they got; also shown while a new domain is set up.
export function SetupSteps({ steps, running }: { steps: DomainSetupStep[]; running: boolean }) {
  const t = useTheme();
  const states = stepStates(steps, running);
  return (
    <>
      {steps.map((s, i) => {
        const state = states[i];
        return (
          <View key={s.id}>
            {i > 0 ? <View style={[styles.stepLine, { backgroundColor: t.border }]} /> : null}
            <View style={styles.step}>
              <Icon icon={STEP_MARK[state].icon} size={MARK} color={STEP_MARK[state].color(t)} />
              <View style={styles.stepText}>
                <Txt variant="body" weight={state === 'running' || state === 'error' ? 'semibold' : 'regular'} color={state === 'waiting' ? t.muted : t.text}>
                  {s.label}
                </Txt>
                {s.message ? (
                  <Txt variant="caption" color={state === 'error' ? t.danger : t.muted}>
                    {s.message}
                  </Txt>
                ) : null}
              </View>
              {state === 'running' && running ? <ActivityIndicator color={t.primary} /> : <Badge label={STEP_BADGE[state].label} tone={STEP_BADGE[state].tone} />}
            </View>
          </View>
        );
      })}
    </>
  );
}

type Picker = 'provider' | 'catchall' | null;

function DomainDetail({ id }: { id: number }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const toast = useToast();
  const { api, active } = useAccounts();
  const acct = active?.id;
  const domains = useQuery({ queryKey: ['admin', acct, 'domains'], queryFn: () => listDomains(api!), enabled: !!api });
  // These only add to the screen: a server that refuses them leaves those rows out.
  const providers = useQuery({ queryKey: ['admin', acct, 'providers'], queryFn: () => listProviders(api!), enabled: !!api, retry: false });
  const mailboxes = useQuery({ queryKey: ['admin', acct, 'mailboxes'], queryFn: () => listMailboxes(api!), enabled: !!api, retry: false });
  const logo = useQuery({ queryKey: ['admin', acct, 'logo', id], queryFn: () => senderLogo(api!, id), enabled: !!api, retry: false });

  const [busy, setBusy] = useState<string | null>(null);
  // Steps as they come back while setup runs here, before the domain list catches up.
  const [liveSteps, setLiveSteps] = useState<DomainSetupStep[] | null>(null);
  const [running, setRunning] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [picker, setPicker] = useState<Picker>(null);
  const [appForm, setAppForm] = useState(false);
  const [subdomain, setSubdomain] = useState('mail');
  const [refreshing, setRefreshing] = useState(false);
  // Setup keeps asking the server for a while; it stops when the screen goes away.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const d = domains.data?.find((x) => x.id === id);

  const refreshAll = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', acct, 'domains'] }),
      qc.invalidateQueries({ queryKey: ['admin', acct, 'providers'] }),
      qc.invalidateQueries({ queryKey: ['admin', acct, 'overview'] }),
      qc.invalidateQueries({ queryKey: ['admin', acct, 'logo', id] }),
    ]);

  // Runs one change, then shows how it went and loads the domain again.
  const act = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    haptics.tap();
    setBusy(key);
    try {
      await fn();
      haptics.success();
      if (done) toast.show(done);
    } catch (e) {
      haptics.warning();
      toast.show(errorText(e));
    } finally {
      await refreshAll().catch(() => undefined);
      if (alive.current) setBusy(null);
    }
  };

  if (domains.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Domain" onBack={leave} />
        <View accessibilityLabel="Loading" style={styles.page}>
          <View style={[styles.block, { backgroundColor: t.surface, height: 270 }]} />
          <View style={[styles.block, { backgroundColor: t.surface, height: 216 }]} />
          <View style={[styles.block, { backgroundColor: t.surface, height: 108 }]} />
        </View>
      </View>
    );
  }
  if (domains.error) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Domain" onBack={leave} />
        <View style={styles.center}>
          <ErrorState message={errorText(domains.error, "The domain couldn't be loaded.")} onRetry={() => void domains.refetch()} />
        </View>
      </View>
    );
  }
  if (!d || !api) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <AppBar title="Domain" onBack={leave} />
        <View style={styles.center}>
          <EmptyState icon={SearchX} title="This domain isn’t here anymore." />
        </View>
      </View>
    );
  }

  const state = domainState(d);
  const steps = liveSteps ?? d.setup.steps;
  const health = d.health;
  const send = sendingState(d.id, providers.data);
  const providerOf = (pid: number | null) => providers.data?.find((p) => p.id === pid);
  const sendingRows = (providers.data ?? []).flatMap((p) => p.domains.filter((x) => x.domainId === d.id).map((x) => ({ provider: p.name, ...x })));
  const noApi = (providers.data ?? []).filter((p) => NO_DOMAIN_API.includes(p.type));
  const sendingDetail = sendingRows.length
    ? sendingRows.map((x) => `${x.provider}: ${x.status === 'verified' ? 'verified' : x.status === 'failed' ? (x.lastError ?? 'failed') : 'waiting for verification'}`).join('\n')
    : noApi.length
      ? `Handled by ${noApi.map((p) => p.name).join(', ')}`
      : 'No sending provider set up for this domain yet.';
  const catchAll = mailboxes.data?.find((m) => m.id === d.catchAllMailboxId);
  const dmarc = logo.data?.dmarc;

  const rerun = async () => {
    if (running) return;
    haptics.tap();
    setRunning(true);
    setSetupError(null);
    try {
      const r = await runDomainSetup(api, d.id, (s) => alive.current && setLiveSteps(s), { cancelled: () => !alive.current });
      if (r.cancelled || !alive.current) return;
      if (r.done) {
        haptics.success();
        toast.show(`${d.name} is ready`);
      } else if (r.error) {
        haptics.warning();
        setSetupError(`Setup stopped${r.step ? ` at “${r.step}”` : ''}. ${r.error}`);
      }
    } catch (e) {
      haptics.warning();
      if (alive.current) setSetupError(errorText(e));
    } finally {
      await refreshAll().catch(() => undefined);
      if (alive.current) {
        setRunning(false);
        setLiveSteps(null);
      }
    }
  };

  const repair = () =>
    act('repair', async () => {
      const r = await repairDomain(api, d.id);
      const failed = r.steps.find((s) => s.status === 'error');
      if (failed) throw new Error(`Repair stopped at “${failed.label}”. ${failed.message ?? ''}`.trim());
    }, 'Repair finished');

  const sendToOpenInbox = async (c: RoutingConflict) => {
    const ok = await confirm(`Send ${c.address} to OpenInbox?`, `Its own Email Routing rule (${c.action}) is turned off, so its mail comes to OpenInbox instead.`, 'Turn off rule');
    if (ok) void act(`rule:${c.address}`, () => disableRule(api, d.id, c.address).then(() => checkDomain(api, d.id)), 'Rule disabled');
  };

  const enforce = async () => {
    if (!dmarc?.fix) return;
    const ok = await confirm(
      'Enforce DMARC?',
      `_dmarc.${d.name} becomes ${dmarc.fix}\n\nMail that fails DMARC then goes to spam. First check that everything sending as ${d.name} passes it: OpenInbox's providers and any other service, such as a newsletter tool.${dmarc.record && /rua=/i.test(dmarc.record) ? ' The DMARC reports your record already asks for show which mail passes.' : ''}`,
      'Enforce DMARC',
    );
    if (ok) void act('dmarc', () => enforceDmarc(api, d.id), 'DMARC enforced');
  };

  const attach = () =>
    act('app', async () => {
      const r = await attachAppDomain(api, d.id, subdomain.trim().toLowerCase());
      if (alive.current) setAppForm(false);
      inform('Attached', `OpenInbox will answer at ${r.url} within a minute or two, once Cloudflare issues the certificate. Sign in again there (sessions are per address).`);
    });

  const remove = async () => {
    const ok = await confirm(`Remove ${d.name}?`, 'OpenInbox turns off its catch-all rule for this domain. Email Routing and DNS records stay as they are.', 'Remove domain', true);
    if (!ok) return;
    haptics.tap();
    setBusy('remove');
    try {
      await deleteDomain(api, d.id);
      haptics.success();
      toast.show('Domain removed');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', acct, 'domains'] }),
        qc.invalidateQueries({ queryKey: ['admin', acct, 'overview'] }),
        qc.invalidateQueries({ queryKey: ['admin', acct, 'zones'] }),
        qc.invalidateQueries({ queryKey: ['admin', acct, 'domains-auto'] }),
      ]).catch(() => undefined);
      leave();
    } catch (e) {
      haptics.warning();
      toast.show(errorText(e));
      if (alive.current) setBusy(null);
    }
  };

  const pickerOptions: SheetOption[] =
    picker === 'provider'
      ? [
          { label: 'The default provider', detail: d.providerId === null ? 'In use' : undefined, icon: d.providerId === null ? Check : Send, onPress: () => void act('provider', () => updateDomain(api, d.id, { providerId: null }), 'Saved') },
          ...(providers.data ?? []).map((p) => ({
            label: p.name,
            detail: d.providerId === p.id ? 'In use' : p.isDefault ? 'The default' : undefined,
            icon: d.providerId === p.id ? Check : Send,
            onPress: () => void act('provider', () => updateDomain(api, d.id, { providerId: p.id }), 'Saved'),
          })),
        ]
      : picker === 'catchall'
        ? [
            { label: 'Off: reject unknown addresses', detail: d.catchAllMailboxId === null ? 'In use' : undefined, icon: d.catchAllMailboxId === null ? Check : CircleX, onPress: () => void act('catchall', () => updateDomain(api, d.id, { catchAllMailboxId: null }), 'Catch-all updated') },
            ...(mailboxes.data ?? []).map((m) => ({
              label: `Deliver to ${m.address}`,
              detail: d.catchAllMailboxId === m.id ? 'In use' : undefined,
              icon: d.catchAllMailboxId === m.id ? Check : Inbox,
              onPress: () => void act('catchall', () => updateDomain(api, d.id, { catchAllMailboxId: m.id }), 'Catch-all updated'),
            })),
          ]
        : [];

  const spinner = <ActivityIndicator color={t.primary} />;
  const setupSection = (
    <Section
      title="Setup"
      note={d.setup.done && !running ? 'Setup is finished. Repair runs every step again if something changed.' : "Setup isn't finished. You can re-run or repair it at any time."}
    >
      <SetupSteps steps={steps} running={running} />
      {setupError ? (
        <View style={styles.inset}>
          <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
            {setupError}
          </Txt>
        </View>
      ) : null}
      {!d.setup.done || running ? (
        <View style={styles.inset}>
          <Button title={running ? 'Setting up…' : 'Re-run setup'} loading={running} onPress={() => void rerun()} />
        </View>
      ) : null}
    </Section>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AppBar title={d.name} subtitle={state.label} onBack={leave} />
      <ScrollView
        contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refreshAll().catch(() => undefined);
              setRefreshing(false);
            }}
            tintColor={t.primary}
          />
        }
      >
        <Section title="Status">
          <Row first icon={Globe} label="State" detail={state.problem} right={<Badge label={state.label} tone={state.tone} />} />
          <Row
            icon={Inbox}
            label="Receiving"
            detail={receivingLabel(d.status)}
            right={
              <Badge
                label={d.status === 'active' ? 'On' : d.status === 'error' ? 'Off' : d.status === 'disabled' ? 'Disabled' : 'Pending'}
                tone={d.status === 'active' ? 'good' : d.status === 'error' ? 'bad' : d.status === 'disabled' ? 'neutral' : 'warn'}
              />
            }
          />
          {send ? <Row icon={Send} label="Sending" detail={sendingDetail} right={<Badge label={sendingLabel(send)} tone={send === 'ok' ? 'good' : send === 'pending' ? 'warn' : 'neutral'} />} /> : null}
          {d.relayed ? <Row icon={Route} label="Through a relay" detail="This domain is in another Cloudflare account. Its mail reaches OpenInbox through the relay Worker there." /> : null}
          <Row icon={AtSign} label="Addresses" detail={plural(d.addresses, 'address', 'addresses')} />
        </Section>

        {!d.setup.done || running ? setupSection : null}

        <Section title="DNS records and health" note={d.healthCheckedAt ? `Checked ${timeAgo(d.healthCheckedAt)}.` : undefined}>
          {health?.items.length ? (
            health.items.map((h, i) => (
              <Row
                key={h.key}
                first={i === 0}
                icon={HEALTH_MARK[h.status].icon}
                iconColor={HEALTH_MARK[h.status].color(t)}
                label={h.label}
                detail={h.detail}
                right={<Badge label={HEALTH_BADGE[h.status].label} tone={HEALTH_BADGE[h.status].tone} />}
              />
            ))
          ) : (
            <Row first icon={HeartPulse} iconColor={t.faint} label="Not checked yet." />
          )}
        </Section>

        <Section note="Repair runs every setup step again and re-syncs the sending DNS records.">
          <Row first icon={HeartPulse} label="Check health now" right={busy === 'check' ? spinner : undefined} onPress={() => void act('check', () => checkDomain(api, d.id), 'Checked')} />
          <Row icon={Wrench} label="Repair" right={busy === 'repair' ? spinner : undefined} onPress={() => void repair()} />
        </Section>

        {health?.conflicts.length ? (
          <Section title="Addresses that bypass OpenInbox" note="Mail to these keeps going to its existing Email Routing rule. Tap one to turn its rule off, so its mail comes to OpenInbox.">
            {health.conflicts.map((c, i) => (
              <Row
                key={c.address}
                first={i === 0}
                icon={Signpost}
                iconColor={t.warning}
                label={c.address}
                detail={c.action}
                right={busy === `rule:${c.address}` ? spinner : undefined}
                onPress={() => void sendToOpenInbox(c)}
              />
            ))}
          </Section>
        ) : null}

        {providers.data ? (
          <Section title="Sending" note="Others are used as fallbacks when it reaches its limit.">
            <Row
              first
              icon={Send}
              label="Send through"
              detail={providerOf(d.providerId)?.name ?? 'The default provider'}
              right={busy === 'provider' ? spinner : undefined}
              onPress={providers.data.length ? () => setPicker('provider') : undefined}
            />
          </Section>
        ) : null}

        <Section title="Catch-all" note="Mail to addresses that don't exist goes here instead of being rejected. Catch-alls attract spam.">
          <Row
            first
            icon={Inbox}
            label={d.catchAllMailboxId === null ? 'Off: reject unknown addresses' : catchAll ? `Deliver to ${catchAll.address}` : 'On'}
            right={busy === 'catchall' ? spinner : undefined}
            onPress={mailboxes.data ? () => setPicker('catchall') : undefined}
          />
        </Section>

        {dmarc ? (
          <Section title="DMARC" note="Mail apps show a sender logo only when DMARC is enforced. The logo itself is added in OpenInbox on the web.">
            <Row
              first
              icon={ShieldCheck}
              iconColor={dmarc.enforced ? t.success : t.warning}
              label={dmarc.enforced ? 'DMARC is enforced' : "DMARC isn't enforced"}
              detail={dmarc.record ?? 'There is no DMARC record.'}
              right={<Badge label={dmarc.enforced ? 'Enforced' : 'Not enforced'} tone={dmarc.enforced ? 'good' : 'warn'} />}
            />
            {!dmarc.enforced && dmarc.fix ? (
              <Row icon={Shield} label="Enforce DMARC" detail={`Sets ${dmarc.fix}`} right={busy === 'dmarc' ? spinner : undefined} onPress={() => void enforce()} />
            ) : null}
          </Section>
        ) : null}

        <Section title="Web app address" note="Cloudflare creates the DNS record and certificate. The workers.dev address keeps working.">
          {d.relayed ? (
            <Row first icon={Link2} iconColor={t.faint} label="Only a domain in the Worker's own Cloudflare account can open the app." />
          ) : d.appHostname ? (
            <Row first icon={ExternalLink} label={d.appHostname} detail="Active" onPress={() => void Linking.openURL(`https://${d.appHostname}`)} />
          ) : appForm ? (
            <View style={styles.form}>
              <Field label="Address" hint={`${subdomain.trim() || 'mail'}.${d.name}`} value={subdomain} onChangeText={setSubdomain} autoCapitalize="none" autoCorrect={false} />
              <View style={styles.buttons}>
                <Button title="Cancel" kind="secondary" onPress={() => setAppForm(false)} style={{ flex: 1 }} />
                <Button title="Attach" loading={busy === 'app'} disabled={!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(subdomain.trim())} onPress={() => void attach()} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <Row first icon={Link2} label={`Use mail.${d.name}`} onPress={() => setAppForm(true)} />
          )}
        </Section>

        {d.setup.done && !running ? setupSection : null}

        <Section note={d.addresses > 0 ? 'A domain with inboxes or aliases can’t be removed. Delete them first.' : undefined}>
          {d.addresses > 0 ? (
            <Row first icon={Trash2} iconColor={t.faint} label="Remove (delete its inboxes first)" />
          ) : (
            <Row first danger icon={Trash2} label="Remove domain" right={busy === 'remove' ? <ActivityIndicator color={t.danger} /> : undefined} onPress={() => void remove()} />
          )}
        </Section>
      </ScrollView>
      <Sheet visible={picker !== null} onClose={() => setPicker(null)} title={picker === 'provider' ? 'Send through' : 'Catch-all'} options={pickerOptions} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 720, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  block: { borderRadius: radius.lg },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 54 },
  stepLine: { height: 1, marginLeft: space.lg + MARK + space.md },
  stepText: { flex: 1, gap: 2 },
  inset: { paddingHorizontal: space.lg, paddingVertical: space.md },
  form: { padding: space.lg, gap: space.lg },
  buttons: { flexDirection: 'row', gap: space.md },
});
