// The domains that receive mail here, each with its state (set up, needs attention, in progress),
// those needing attention first. Domains in the Cloudflare accounts that aren't here yet can be
// set up all at once, as on the web app's Domains page, or one at a time.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cloud, Globe, Plus } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { autoAddDomains, listDomains, listProviders, listZones, skippedZones, type AutoProgress, type DomainInfo, type ProviderSummary } from '@/api/admin-system';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Row, Section } from '@/components/Rows';
import { useToast } from '@/components/Toast';
import { domainState, errorText, plural, receivingLabel, sendingLabel, sendingState, waitingZones, zoneLabel } from '@/lib/admin-system';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { AppBar, Badge, Button, EmptyState, ErrorState, IconButton, radius, Skeleton, space, Txt } from '@/ui';

const ADD = '/admin/domains/add' as Href;

export default function DomainsScreen() {
  return (
    <AdminGate>
      <Domains />
    </AdminGate>
  );
}

function Domains() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const toast = useToast();
  const { api, active } = useAccounts();
  const acct = active?.id;
  const domains = useQuery({ queryKey: ['admin', acct, 'domains'], queryFn: () => listDomains(api!), enabled: !!api });
  // The rest only add to the list: without them (no Cloudflare token, an older server) it still works.
  const providers = useQuery({ queryKey: ['admin', acct, 'providers'], queryFn: () => listProviders(api!), enabled: !!api, retry: false });
  const zones = useQuery({ queryKey: ['admin', acct, 'zones'], queryFn: () => listZones(api!), enabled: !!api, retry: false });
  const auto = useQuery({ queryKey: ['admin', acct, 'domains-auto'], queryFn: () => skippedZones(api!), enabled: !!api, retry: false });
  const [progress, setProgress] = useState<AutoProgress | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Setting domains up takes minutes; it stops when the screen goes away.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refreshAll = () =>
    Promise.all(
      [['domains'], ['providers'], ['zones'], ['domains-auto'], ['overview']].map((k) => qc.invalidateQueries({ queryKey: ['admin', acct, ...k] })),
    );

  const setUpAll = async () => {
    if (!api || (progress && progress.phase !== 'finished')) return;
    haptics.tap();
    try {
      const r = await autoAddDomains(api, (p) => alive.current && setProgress(p), { cancelled: () => !alive.current });
      if (!alive.current) return;
      const failed = r.rows.filter((x) => x.state === 'error').length;
      const done = r.rows.filter((x) => x.state === 'done').length;
      if (failed || r.error) haptics.warning();
      else haptics.success();
      if (r.rows.length) toast.show(failed ? `${plural(done, 'domain')} set up, ${failed} failed` : `${plural(done, 'domain')} set up`);
    } finally {
      await refreshAll().catch(() => undefined);
    }
  };

  const add = () => router.push(ADD);
  const bar = <AppBar title="Domains" right={<IconButton icon={Plus} label="Add a domain" onPress={add} />} />;

  if (domains.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <View accessibilityLabel="Loading" style={styles.page}>
          <View style={[styles.block, { backgroundColor: t.surface }]}>
            {Array.from({ length: 4 }, (_, i) => (
              <View key={i} style={styles.skeletonRow}>
                <Skeleton width={32} height={32} round={9} />
                <View style={{ flex: 1, gap: space.sm }}>
                  <Skeleton width={i % 2 ? '40%' : '50%'} height={13} />
                  <Skeleton width="75%" />
                </View>
                <Skeleton width={56} height={20} round={radius.pill} />
              </View>
            ))}
          </View>
        </View>
      </View>
    );
  }
  if (domains.error || !domains.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <View style={styles.center}>
          <ErrorState message={errorText(domains.error, "The domains couldn't be loaded.")} onRetry={() => void domains.refetch()} />
        </View>
      </View>
    );
  }

  const list = domains.data;
  const states = new Map(list.map((d) => [d.id, domainState(d)]));
  const attention = list.filter((d) => states.get(d.id)!.attention);
  const rest = list.filter((d) => !states.get(d.id)!.attention);
  // Only offered by servers that add domains automatically (GET /domains/auto answers).
  const waiting = auto.isSuccess ? waitingZones(zones.data, auto.data.skipped) : [];
  const busy = !!progress && progress.phase !== 'finished';

  const rows = (items: DomainInfo[]) =>
    items.map((d, i) => <DomainRow key={d.id} domain={d} first={i === 0} providers={providers.data} />);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {bar}
      <ScrollView
        contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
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
        {progress ? (
          <AutoSetup progress={progress} onClose={busy ? undefined : () => setProgress(null)} />
        ) : waiting.length ? (
          <Section note={waiting.map(zoneLabel).join(', ')}>
            <Row
              first
              icon={Cloud}
              iconColor={t.warning}
              label={`${plural(waiting.length, 'domain')} in your Cloudflare accounts ${waiting.length === 1 ? "isn't" : "aren't"} set up here yet`}
              right={<Badge label="New" tone="warn" />}
            />
            <View style={styles.inset}>
              <Button title={`Set ${waiting.length === 1 ? 'it' : 'them all'} up`} onPress={() => void setUpAll()} />
            </View>
          </Section>
        ) : null}

        {list.length === 0 ? (
          <EmptyState icon={Globe} title="No domains yet" text="Add a domain from your Cloudflare account to start receiving mail." action={<Button title="Add a domain" icon={Plus} onPress={add} />} />
        ) : (
          <>
            {attention.length ? <Section title="Needs attention">{rows(attention)}</Section> : null}
            {rest.length ? (
              <Section
                title={attention.length ? 'Other domains' : 'Domains'}
                note="Everything is set up through the Cloudflare API, and you can re-run or repair setup from a domain at any time."
              >
                {rows(rest)}
              </Section>
            ) : null}
            <Button title="Add a domain" kind="secondary" icon={Plus} onPress={add} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function DomainRow({ domain: d, first, providers }: { domain: DomainInfo; first: boolean; providers: ProviderSummary[] | undefined }) {
  const t = useTheme();
  const state = domainState(d);
  const send = sendingState(d.id, providers);
  const facts = [receivingLabel(d.status), send ? sendingLabel(send) : null, plural(d.addresses, 'address', 'addresses'), d.relayed ? 'through a relay' : null].filter(Boolean).join(' · ');
  return (
    <Row
      first={first}
      icon={Globe}
      iconColor={state.tone === 'bad' ? t.danger : state.tone === 'warn' ? t.warning : state.tone === 'good' ? t.primary : t.muted}
      label={d.name}
      detail={state.problem ? `${facts}\n${state.problem}` : facts}
      right={<Badge label={state.label} tone={state.tone} />}
      onPress={() => router.push(`/admin/domains/${d.id}` as Href)}
    />
  );
}

const ROW_BADGE = {
  waiting: { label: 'Waiting', tone: 'neutral' },
  done: { label: 'Done', tone: 'good' },
  error: { label: 'Failed', tone: 'bad' },
} as const;

// "Set them all up": each domain the token reaches, one after another.
function AutoSetup({ progress: p, onClose }: { progress: AutoProgress; onClose?: () => void }) {
  const t = useTheme();
  return (
    <>
      <Section title="Setting up your domains" note={p.phase === 'finished' ? undefined : 'Every domain the Cloudflare token can reach, one after another. Keep this screen open.'}>
        {p.phase === 'finding' ? <Row first icon={Cloud} label="Looking for domains in your Cloudflare accounts…" right={<ActivityIndicator color={t.primary} />} /> : null}
        {p.phase !== 'finding' && !p.rows.length && !p.error ? <Row first icon={Cloud} label="Every domain the token can reach is already set up." /> : null}
        {p.rows.map((r, i) => (
          <Row
            key={r.id}
            first={i === 0 && p.phase !== 'finding'}
            icon={Globe}
            label={r.relayed ? `${r.name} (through a relay)` : r.name}
            detail={r.detail}
            right={r.state === 'working' ? <ActivityIndicator color={t.primary} /> : <Badge label={ROW_BADGE[r.state].label} tone={ROW_BADGE[r.state].tone} />}
          />
        ))}
        {p.error ? (
          <View style={styles.inset}>
            <Txt accessibilityRole="alert" variant="callout" color={t.danger}>
              {p.error}
            </Txt>
          </View>
        ) : null}
        {onClose ? (
          <View style={styles.inset}>
            <Button title="Close" kind="secondary" onPress={onClose} />
          </View>
        ) : null}
      </Section>
      {p.skipped.length ? (
        <Section title="Left for you to decide" note="Add these one at a time with Add a domain.">
          {p.skipped.map((s, i) => (
            <Row key={s.zoneId} first={i === 0} icon={Globe} iconColor={t.muted} label={s.name} detail={s.detail} />
          ))}
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 720, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  inset: { paddingHorizontal: space.lg, paddingVertical: space.md },
  block: { borderRadius: radius.lg, overflow: 'hidden' },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, minHeight: 60 },
});
