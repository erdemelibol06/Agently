import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Icon, IconButton, Screen } from '@/components';
import { getSpendRows } from '@/db/aiRepository';
import { getPosts, type Post } from '@/db/contentRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { QuotaPill } from '@/features/ai/QuotaPill';
import { Panel, Tile } from '@/features/dashboard/Panel';
import { PerformancePanel } from '@/features/dashboard/PerformancePanel';
import { SpendPanel } from '@/features/dashboard/SpendPanel';
import { WeekStrip } from '@/features/dashboard/WeekStrip';
import { spendLimitStatus } from '@/features/ai/spendLimit';
import { MediaThumb } from '@/features/media/MediaThumb';
import { StartCard } from '@/features/onboarding/StartCard';
import { toBulkRow } from '@/features/pool/bulkService';
import { usePoolState } from '@/features/pool/PoolContext';
import { ProductionCard } from '@/features/pool/ProductionCard';
import { usePoolData } from '@/features/pool/usePoolData';
import { getMetaConfig } from '@/features/social/metaService';
import { loadStatRows } from '@/features/social/statsService';
import type { LimitState, SpendRow } from '@/lib/ai/spend';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { nextReadyPost, PANELS_KEY, parsePanels, type PanelId, type PanelState } from '@/lib/dashboard';
import { bulkStatus, bulkWindow, SELECTABLE } from '@/lib/pool/bulk';
import { dashboardCounts, type PoolSection } from '@/lib/pool/sections';
import { toLocalStamp } from '@/lib/schedule';
import type { StatRow } from '@/lib/social/stats';
import { useTheme } from '@/theme';

/** Anasayfa: başlangıç listesi, görsel üretimi ve pano (içerik durumu, performans, yapay zekâ kullanımı). */
export default function HomeScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { entries } = usePoolData();
  const es = usePoolState();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [connected, setConnected] = useState(false);
  const [spend, setSpend] = useState<SpendRow[]>([]);
  const [panels, setPanels] = useState<PanelState | null>(null);
  const [limit, setLimit] = useState<LimitState | null>(null);
  const today = todayIso();

  const load = useCallback(async () => {
    const [p, s, cfg, sp, raw, lim] = await Promise.all([
      getPosts(db),
      loadStatRows(db).catch(() => []),
      getMetaConfig(db).catch(() => null),
      getSpendRows(db).catch(() => []),
      getSetting(db, PANELS_KEY),
      spendLimitStatus(db).catch(() => null),
    ]);
    setLimit(lim);
    setPosts(p);
    setStats(s);
    setConnected(!!cfg);
    setSpend(sp);
    setPanels(parsePanels(raw));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  // Üretim ilerledikçe sayılar ve harcama yenilenir.
  React.useEffect(() => {
    if (es.version > 0) load();
  }, [es.version, load]);

  const toggle = (id: PanelId) => {
    if (!panels) return;
    const next = { ...panels, [id]: !panels[id] };
    setPanels(next);
    setSetting(db, PANELS_KEY, JSON.stringify(next)).catch(() => {});
  };

  const counts = useMemo(
    () => dashboardCounts((entries ?? []).map((e) => ({ hasPost: !!e.post, itemCount: e.items.length })), posts ?? [], today.slice(0, 7)),
    [entries, posts, today],
  );
  const bulkReady = useMemo(() => bulkWindow((entries ?? []).map(toBulkRow), today).filter((r) => SELECTABLE.includes(bulkStatus(r))).length, [entries, today]);
  const next = nextReadyPost(posts ?? [], toLocalStamp(new Date()));
  const goPool = (bolum: PoolSection) => router.navigate({ pathname: '/havuz', params: { bolum, t: String(Date.now()) } });
  const loading = !entries || !posts || !panels;

  return (
    <Screen
      title="Anasayfa"
      subtitle={formatLong(today)}
      hasTabBar
      headerTop={<QuotaPill />}
      headerRight={
        <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
          <IconButton icon="calendar" label="Aylık takvim" onPress={() => router.push('/takvim')} />
          <IconButton icon="plus" label="Özel gün ekle" onPress={() => router.push('/gun/yeni')} />
        </View>
      }
    >
      <View style={{ gap: t.spacing.lg }}>
        <StartCard />
        <ProductionCard />
        {bulkReady >= 2 ? <Button title={`Toplu hazırla · ${bulkReady} gün hazır`} icon="check" variant="secondary" onPress={() => router.push('/toplu-hazirla')} /> : null}

        {loading ? null : (
          <>
            <WeekStrip entries={entries} today={today} open={panels.hafta} onToggle={() => toggle('hafta')} />
            <Panel
              icon="grid"
              title="İçerik durumu"
              summary={`${counts.waiting} seçim bekliyor · ${counts.ready} hazır · ${counts.todo} çalışılacak`}
              open={panels.durum}
              onToggle={() => toggle('durum')}
            >
              {next ? (
                <Pressable
                  onPress={() => router.push({ pathname: '/hazir/[id]', params: { id: String(next.post.id) } })}
                  accessibilityRole="button"
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: t.spacing.md,
                    padding: t.spacing.sm + 2,
                    borderRadius: t.radius.md,
                    backgroundColor: next.due ? t.colors.warningSoft : t.colors.infoSoft,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <MediaThumb fileName={next.post.fileName} kind={next.post.kind} thumbFile={next.post.thumbFile} style={{ width: 40, height: 50, borderRadius: 8, backgroundColor: t.colors.surfaceMuted }} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <AppText variant="caption" color={next.due ? 'warning' : 'primary'} style={{ fontFamily: t.fonts.semibold }}>
                      {next.due ? 'Paylaşım zamanı geldi' : 'Sıradaki paylaşım'}
                    </AppText>
                    <AppText variant="label" numberOfLines={1}>
                      {next.post.name}
                    </AppText>
                    <AppText variant="caption" color="textSecondary">
                      {formatLong(next.post.scheduledAt.slice(0, 10))} · {next.post.scheduledAt.slice(11, 16)}
                    </AppText>
                  </View>
                  <Icon name="chevronRight" size={16} color={t.colors.textSecondary} strokeWidth={2} />
                </Pressable>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm }}>
                <Tile label="Paylaşılan" value={String(counts.shared)} caption={`bu ay ${counts.sharedThisMonth}`} color={t.colors.success} onPress={() => goPool('onayli')} />
                <Tile label="Hazır" value={String(counts.ready)} caption="paylaşım sırasında" color={t.colors.primary} onPress={() => goPool('onayli')} />
                <Tile label="Seçim bekleyen" value={String(counts.waiting)} caption="görselleri hazır" color={t.colors.warning} onPress={() => goPool('secim')} />
                <Tile label="Çalışılacak" value={String(counts.todo)} caption={es.currentKey ? 'görseller üretiliyor' : 'görseli henüz yok'} color={t.colors.textSecondary} onPress={() => goPool('hazirlanacak')} />
              </View>
              <AppText variant="caption" color="textTertiary">
                Önümüzdeki 30 günün içerikleri. Kutucuğa dokununca Havuz'da ilgili bölüm açılır.
              </AppText>
            </Panel>

            <PerformancePanel rows={stats} connected={connected} open={panels.performans} onToggle={() => toggle('performans')} />
            <SpendPanel rows={spend} limit={limit} onLimitChange={load} open={panels.harcama} onToggle={() => toggle('harcama')} />
          </>
        )}
      </View>
    </Screen>
  );
}
