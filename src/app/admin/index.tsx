// Administration home: how the server is doing (mail today and this week, problems, sending
// providers, storage) and the way into users, inboxes, domains, mail flow and activity. Mirrors
// the web app's Overview page, from the same admin API (GET /overview).
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Activity, ChevronRight, CircleCheck, Database, Globe, Inbox, Info, MailWarning, MailX, Paperclip, RefreshCw, Send, Server, Users, Waypoints } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import { useAccounts } from '@/accounts/AccountProvider';
import { AdminGate } from '@/components/AdminGate';
import { Row, Section } from '@/components/Rows';
import { fileSize } from '@/lib/base64';
import { useTheme } from '@/lib/theme';
import { AppBar, Badge, ErrorState, Icon, IconButton, radius, Skeleton, space, Tap, Txt, type LucideIcon } from '@/ui';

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
  // Older servers don't count domains with a sending problem.
  problems: { unparsed: number; failed: number; scheduled: number; domainErrors: number; domainSendingErrors?: number; providerErrors: number };
  providers: { id: number; type: string; name: string; status: string; isDefault: boolean; lastError: string | null; dailyLimit: number | null; usedToday: number }[];
  storage?: { d1Bytes: number | null; d1Limit: number; daysUntilFull: number | null };
  storageMode?: string;
  update?: { current: string; latest: string | null; available: boolean };
}

interface Problem {
  icon: LucideIcon;
  label: string;
  href: string | null;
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
      <AdminOverview />
    </AdminGate>
  );
}

function AdminOverview() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { api, active } = useAccounts();
  const q = useQuery({ queryKey: ['admin', active?.id, 'overview'], queryFn: () => api!.admin<Overview>('GET', '/overview'), enabled: !!api });
  const bar = <AppBar title="Administration" right={<IconButton icon={RefreshCw} label="Refresh" onPress={() => void q.refetch()} />} />;

  if (q.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <HomeSkeleton />
      </View>
    );
  }
  if (q.error || !q.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {bar}
        <View style={styles.center}>
          <ErrorState message={q.error instanceof ApiError ? q.error.message : 'The overview could not be loaded.'} onRetry={() => void q.refetch()} />
        </View>
      </View>
    );
  }

  const o = q.data;
  const go = (href: string) => router.push(href as Href);
  const sendingErrors = o.problems.domainSendingErrors ?? 0;
  const problems = [
    o.problems.failed > 0 && { icon: MailX, label: `${plural(o.problems.failed, 'message')} failed to send`, href: '/admin/mailflow' },
    o.problems.domainErrors > 0 && { icon: Globe, label: `${plural(o.problems.domainErrors, 'domain')} not receiving mail`, href: '/admin/domains' },
    sendingErrors > 0 && { icon: Send, label: plural(sendingErrors, 'domain with a sending problem', 'domains with a sending problem'), href: '/admin/domains' },
    o.problems.providerErrors > 0 && { icon: Server, label: `${plural(o.problems.providerErrors, 'sending provider')} reporting errors`, href: null },
    o.problems.unparsed > 0 && { icon: MailWarning, label: `${plural(o.problems.unparsed, 'message')} couldn't be read`, href: '/admin/mailflow' },
  ].filter(Boolean) as Problem[];
  const storage = o.storage;
  const used = storage?.d1Bytes != null && storage.d1Limit ? storage.d1Bytes / storage.d1Limit : null;
  const usedTone = used == null ? 'neutral' : used > 0.85 ? 'bad' : used > 0.6 ? 'warn' : 'neutral';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {bar}
      <ScrollView
        contentContainerStyle={[styles.page, { paddingBottom: space.xxxl + insets.bottom }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.primary} />}
      >
        <View style={styles.head}>
          <Txt variant="display" numberOfLines={2} accessibilityRole="header">
            {o.instanceName || active?.server.replace(/^https?:\/\//, '')}
          </Txt>
        </View>

        {o.update?.available && o.update.latest ? (
          <View style={[styles.notice, { backgroundColor: t.primarySoft }]}>
            <Icon icon={Info} size={18} color={t.primarySoftText} />
            <Txt variant="callout" color={t.primarySoftText} style={{ flex: 1 }}>
              Version {o.update.latest} is out (this server runs {o.update.current}). Update it from your repository.
            </Txt>
          </View>
        ) : null}

        {problems.length > 0 ? (
          <Section title="Needs attention">
            {problems.map((p, i) => (
              <AttentionRow key={p.label} first={i === 0} icon={p.icon} label={p.label} onPress={p.href ? () => go(p.href!) : undefined} />
            ))}
          </Section>
        ) : (
          <Section>
            <Row first icon={CircleCheck} iconColor={t.success} label="All systems normal" />
          </Section>
        )}

        <View style={{ gap: space.sm }}>
          <Txt variant="overline" color={t.faint} style={{ paddingHorizontal: space.md }}>
            Mail
          </Txt>
          <View style={styles.tiles}>
            <Tile label="Received today" value={o.stats.today.received} />
            <Tile label="Sent today" value={o.stats.today.sent} />
            <Tile label="Spam today" value={o.stats.today.spam} />
            <Tile label="Received, 7 days" value={o.stats.week.received} />
            <Tile label="Sent, 7 days" value={o.stats.week.sent} />
            <Tile label="Unread in inboxes" value={o.stats.unread} />
          </View>
        </View>

        <Section title="Manage">
          <Row first icon={Users} label="Users" detail={plural(o.counts.users, 'person', 'people')} onPress={() => go('/admin/users')} />
          <Row icon={Inbox} label="Inboxes" detail={`${plural(o.counts.mailboxes, 'inbox', 'inboxes')}, ${plural(o.counts.aliases, 'alias', 'aliases')}`} onPress={() => go('/admin/inboxes')} />
          <Row
            icon={Globe}
            label="Domains"
            detail={plural(o.counts.domains, 'domain')}
            right={o.problems.domainErrors > 0 || sendingErrors > 0 ? <Badge label="Attention" tone="warn" /> : undefined}
            onPress={() => go('/admin/domains')}
          />
          <Row
            icon={Waypoints}
            label="Mail flow"
            detail={o.problems.scheduled > 0 ? `Failed sends, blocked senders · ${o.problems.scheduled} scheduled` : 'Failed sends, suppressed and blocked addresses'}
            right={o.problems.failed > 0 ? <Badge label={String(o.problems.failed)} tone="bad" /> : undefined}
            onPress={() => go('/admin/mailflow')}
          />
          <Row icon={Activity} label="Activity" detail="Who did what, and when" onPress={() => go('/admin/activity')} />
        </Section>

        {o.providers.length > 0 && (
          <Section title="Sending" note="Adding providers or changing their keys is done in OpenInbox on the web.">
            {o.providers.map((p, i) => (
              <Row
                key={p.id}
                first={i === 0}
                icon={Send}
                iconColor={p.status === 'error' ? t.danger : t.muted}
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
              icon={Database}
              iconColor={t.muted}
              label="Database"
              detail={
                storage.d1Bytes != null
                  ? `${fileSize(storage.d1Bytes)} of ${fileSize(storage.d1Limit)}${storage.daysUntilFull ? ` · full in about ${storage.daysUntilFull} days` : ''}`
                  : 'Size unknown'
              }
              right={used != null ? <Badge label={`${Math.round(used * 100)}%`} tone={usedTone} /> : undefined}
            />
            {used != null ? (
              <View style={styles.meter}>
                <View style={[styles.track, { backgroundColor: t.surface2 }]}>
                  <View style={[styles.fill, { width: `${Math.max(2, Math.min(100, Math.round(used * 100)))}%`, backgroundColor: usedTone === 'bad' ? t.danger : usedTone === 'warn' ? t.warning : t.primary }]} />
                </View>
              </View>
            ) : null}
            <Row icon={Paperclip} iconColor={t.muted} label="Attachments" detail={o.storageMode === 'r2' ? 'Kept in R2' : 'Kept in the database (small ones only)'} />
          </Section>
        )}
      </ScrollView>
    </View>
  );
}

// A problem, tinted red so it's seen before anything else on the page.
function AttentionRow({ icon, label, onPress, first }: { icon: LucideIcon; label: string; onPress?: () => void; first: boolean }) {
  const t = useTheme();
  const body = (
    <View style={[styles.attention, { backgroundColor: t.dangerSoft, marginTop: first ? 0 : 1 }]}>
      <Icon icon={icon} size={20} color={t.danger} />
      <Txt variant="body" weight="medium" numberOfLines={2} style={{ flex: 1 }}>
        {label}
      </Txt>
      {onPress ? <Icon icon={ChevronRight} size={18} color={t.danger} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} scale={0.98}>
      {body}
    </Tap>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value.toLocaleString()}`} style={[styles.tile, { backgroundColor: t.surface }]}>
      <Txt variant="title" numberOfLines={1} adjustsFontSizeToFit>
        {value.toLocaleString()}
      </Txt>
      <Txt variant="caption" color={t.muted} numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

// The page's shape while the overview loads.
function HomeSkeleton() {
  const t = useTheme();
  return (
    <View accessibilityLabel="Loading" style={styles.page}>
      <View style={styles.head}>
        <Skeleton width="55%" height={30} />
      </View>
      <View style={[styles.block, { backgroundColor: t.surface, height: 54 }]} />
      <View style={styles.tiles}>
        {Array.from({ length: 6 }, (_, i) => (
          <View key={i} style={[styles.tile, { backgroundColor: t.surface, gap: space.sm }]}>
            <Skeleton width={44} height={22} />
            <Skeleton width="80%" />
          </View>
        ))}
      </View>
      <View style={[styles.block, { backgroundColor: t.surface }]}>
        {Array.from({ length: 5 }, (_, i) => (
          <View key={i} style={styles.skeletonRow}>
            <Skeleton width={32} height={32} round={9} />
            <View style={{ flex: 1, gap: space.sm }}>
              <Skeleton width={i % 2 ? '35%' : '45%'} height={13} />
              <Skeleton width="60%" />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.xl, maxWidth: 720, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center' },
  head: { paddingHorizontal: space.xs, paddingTop: space.xs },
  notice: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.lg },
  attention: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, minHeight: 54 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexBasis: '30%', flexGrow: 1, borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.md, gap: 2 },
  meter: { paddingLeft: space.lg + 32 + space.md, paddingRight: space.lg, paddingBottom: 14 },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill },
  block: { borderRadius: radius.lg, overflow: 'hidden' },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, minHeight: 54 },
});
