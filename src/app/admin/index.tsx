// Administration home: how the server is doing (mail today and this week, problems, sending
// providers, storage) and the way into users, inboxes, domains, mail flow and activity. Mirrors
// the web app's Overview page, from the same admin API (GET /overview).
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Badge, Row, Section } from '@/components/Rows';
import { Centered, ErrorText } from '@/components/ui';
import { fileSize } from '@/lib/base64';
import { useTheme } from '@/lib/theme';

interface Counts {
  received: number;
  sent: number;
  spam: number;
  rejected: number;
}

interface Overview {
  instanceName?: string;
  stats: { today: Counts; week: Counts; unread: number; messages: number };
  counts: { users: number; mailboxes: number; aliases: number; domains: number; providers: number };
  problems: { unparsed: number; failed: number; scheduled: number; domainErrors: number; providerErrors: number };
  providers: { id: number; type: string; name: string; status: string; isDefault: boolean; lastError: string | null; dailyLimit: number | null; usedToday: number }[];
  storage?: { d1Bytes: number | null; d1Limit: number; daysUntilFull: number | null };
  storageMode?: string;
  update?: { current: string; latest: string | null; available: boolean };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// A provider's status: 'unknown' until its first test or send.
const PROVIDER_STATUS: Record<string, { label: string; tone: 'good' | 'bad' | 'neutral' }> = {
  connected: { label: 'Working', tone: 'good' },
  error: { label: 'Error', tone: 'bad' },
  unknown: { label: 'Not tested', tone: 'neutral' },
};

export default function AdminHome() {
  return (
    <AdminGate>
      <Stack.Screen options={{ title: 'Administration' }} />
      <AdminOverview />
    </AdminGate>
  );
}

function AdminOverview() {
  const t = useTheme();
  const { api, active } = useAccounts();
  const q = useQuery({ queryKey: ['admin', active?.id, 'overview'], queryFn: () => api!.admin<Overview>('GET', '/overview'), enabled: !!api });

  if (q.isLoading) {
    return (
      <Centered>
        <ActivityIndicator color={t.primary} />
      </Centered>
    );
  }
  if (q.error || !q.data) {
    return (
      <Centered>
        <ErrorText>{q.error instanceof ApiError ? q.error.message : 'The overview could not be loaded.'}</ErrorText>
      </Centered>
    );
  }

  const o = q.data;
  const go = (href: string) => router.push(href as Href);
  const problems = [
    o.problems.failed > 0 && { label: `${plural(o.problems.failed, 'message')} failed to send`, href: '/admin/mailflow' },
    o.problems.domainErrors > 0 && { label: `${plural(o.problems.domainErrors, 'domain')} need attention`, href: '/admin/domains' },
    o.problems.providerErrors > 0 && { label: `${plural(o.problems.providerErrors, 'sending provider')} reporting errors`, href: null },
    o.problems.unparsed > 0 && { label: `${plural(o.problems.unparsed, 'message')} couldn't be read`, href: '/admin/mailflow' },
  ].filter(Boolean) as { label: string; href: string | null }[];
  const storage = o.storage;
  const used = storage?.d1Bytes != null && storage.d1Limit ? storage.d1Bytes / storage.d1Limit : null;

  return (
    <ScrollView
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.primary} />}
    >
      <View style={styles.head}>
        <Text style={[styles.instance, { color: t.text }]}>{o.instanceName || active?.server.replace(/^https?:\/\//, '')}</Text>
        {o.update?.available && o.update.latest ? (
          <Text style={{ color: t.muted, fontSize: 13 }}>
            Version {o.update.latest} is out (this server runs {o.update.current}). Update it from your repository.
          </Text>
        ) : null}
      </View>

      {problems.length > 0 && (
        <Section title="Needs attention">
          {problems.map((p, i) => (
            <Row key={p.label} first={i === 0} label={p.label} right={<Badge label="!" tone="bad" />} onPress={p.href ? () => go(p.href!) : undefined} />
          ))}
        </Section>
      )}

      <Section title="Mail">
        <View style={styles.tiles}>
          <Tile label="Received today" value={o.stats.today.received} />
          <Tile label="Sent today" value={o.stats.today.sent} />
          <Tile label="Spam today" value={o.stats.today.spam} />
          <Tile label="Received, 7 days" value={o.stats.week.received} />
          <Tile label="Sent, 7 days" value={o.stats.week.sent} />
          <Tile label="Unread in inboxes" value={o.stats.unread} />
        </View>
      </Section>

      <Section title="Manage">
        <Row first label="Users" detail={plural(o.counts.users, 'person', 'people')} onPress={() => go('/admin/users')} />
        <Row label="Inboxes" detail={`${plural(o.counts.mailboxes, 'inbox', 'inboxes')}, ${plural(o.counts.aliases, 'alias', 'aliases')}`} onPress={() => go('/admin/inboxes')} />
        <Row
          label="Domains"
          detail={plural(o.counts.domains, 'domain')}
          right={o.problems.domainErrors > 0 ? <Badge label="Attention" tone="warn" /> : undefined}
          onPress={() => go('/admin/domains')}
        />
        <Row
          label="Mail flow"
          detail={o.problems.scheduled > 0 ? `Failed sends, blocked senders · ${o.problems.scheduled} scheduled` : 'Failed sends, suppressed and blocked addresses'}
          right={o.problems.failed > 0 ? <Badge label={String(o.problems.failed)} tone="bad" /> : undefined}
          onPress={() => go('/admin/mailflow')}
        />
        <Row label="Activity" detail="Who did what, and when" onPress={() => go('/admin/activity')} />
      </Section>

      {o.providers.length > 0 && (
        <Section title="Sending" note="Adding providers or changing their keys is done in OpenInbox on the web.">
          {o.providers.map((p, i) => (
            <Row
              key={p.id}
              first={i === 0}
              label={`${p.name}${p.isDefault ? ' (default)' : ''}`}
              detail={p.lastError ?? (p.dailyLimit ? `${p.usedToday} of ${p.dailyLimit} sent today` : `${p.usedToday} sent today`)}
              right={<Badge label={PROVIDER_STATUS[p.status]?.label ?? p.status} tone={PROVIDER_STATUS[p.status]?.tone ?? 'neutral'} />}
            />
          ))}
        </Section>
      )}

      {storage && (
        <Section title="Storage">
          <Row
            first
            label="Database"
            detail={
              storage.d1Bytes != null
                ? `${fileSize(storage.d1Bytes)} of ${fileSize(storage.d1Limit)}${storage.daysUntilFull ? ` · full in about ${storage.daysUntilFull} days` : ''}`
                : 'Size unknown'
            }
            right={used != null ? <Badge label={`${Math.round(used * 100)}%`} tone={used > 0.85 ? 'bad' : used > 0.6 ? 'warn' : 'neutral'} /> : undefined}
          />
          <Row label="Attachments" detail={o.storageMode === 'r2' ? 'Kept in R2' : 'Kept in the database (small ones only)'} />
        </Section>
      )}
    </ScrollView>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  const t = useTheme();
  return (
    <View style={[styles.tile, { borderColor: t.border }]}>
      <Text style={[styles.tileValue, { color: t.text }]}>{value.toLocaleString()}</Text>
      <Text style={[styles.tileLabel, { color: t.muted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 20, maxWidth: 720, width: '100%', alignSelf: 'center' },
  head: { gap: 4, paddingHorizontal: 4 },
  instance: { fontSize: 22, fontWeight: '700' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '33.33%', padding: 12, gap: 2, borderColor: 'transparent' },
  tileValue: { fontSize: 20, fontWeight: '700' },
  tileLabel: { fontSize: 12 },
});
