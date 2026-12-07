import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, Icon, IconButton, Screen, SegmentedControl } from '@/components';
import { getPosts } from '@/db/contentRepository';
import { getUncheckedItems } from '@/db/poolRepository';
import { DayRow } from '@/features/calendar/DayRow';
import { useCalendarData } from '@/features/calendar/useCalendarData';
import { auditExistingImages } from '@/features/pool/audit';
import { usePoolEngine, usePoolState } from '@/features/pool/PoolContext';
import { ProductionCard } from '@/features/pool/ProductionCard';
import { entryBadge, usePoolData, type PoolEntry } from '@/features/pool/usePoolData';
import { ReadyList } from '@/features/ready/ReadyList';
import { toBulkRow } from '@/features/pool/bulkService';
import { bulkStatus, bulkWindow, SELECTABLE } from '@/lib/pool/bulk';
import { todayIso } from '@/lib/calendar/engine';
import { initialSection, parseSection, POOL_SECTIONS, SECTION_LABELS, sectionOf, type PoolSection } from '@/lib/pool/sections';
import { useTheme } from '@/theme';

/**
 * İçerik Havuzu: üç bölüm.
 *  Seçim bekliyor — görselleri hazır günler (dokununca alternatifler ve onay ekranı açılır)
 *  Onaylanan — paylaşıma hazır ve paylaşılmış içerikler
 *  Hazırlanacak — görseli henüz olmayan günler
 */
export default function PoolScreen() {
  const t = useTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const engine = usePoolEngine();
  const es = usePoolState();
  const params = useLocalSearchParams<{ bolum?: string; t?: string }>();
  const { entries } = usePoolData();
  const { data } = useCalendarData();
  const [section, setSection] = useState<PoolSection | null>(parseSection(params.bolum));
  const [readyCount, setReadyCount] = useState<number | null>(null);
  const [unchecked, setUnchecked] = useState(0);
  const [audit, setAudit] = useState<string | null>(null);
  const today = todayIso();

  // Ana sayfadaki kutucuklardan gelince ilgili bölüm açılır.
  useEffect(() => {
    const s = parseSection(params.bolum);
    if (s) setSection(s);
  }, [params.bolum, params.t]);

  const loadReady = useCallback(async () => {
    const posts = await getPosts(db);
    setReadyCount(posts.filter((p) => p.status === 'ready').length);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadReady();
    }, [loadReady]),
  );

  useEffect(() => {
    getUncheckedItems(db)
      .then((l) => setUnchecked(l.length))
      .catch(() => setUnchecked(0));
  }, [db, entries]);

  const groups = useMemo(() => {
    const g: Record<PoolSection, PoolEntry[]> = { secim: [], onayli: [], hazirlanacak: [] };
    for (const e of entries ?? []) g[sectionOf({ hasPost: !!e.post, itemCount: e.items.length })].push(e);
    return g;
  }, [entries]);

  // Toplu hazırlamaya uygun gün sayısı (ana sayfadaki düğmeyle aynı hesap).
  const bulkReady = useMemo(() => bulkWindow((entries ?? []).map(toBulkRow), today).filter((r) => SELECTABLE.includes(bulkStatus(r))).length, [entries, today]);

  const counts = { secim: groups.secim.length, onayli: readyCount ?? 0, hazirlanacak: groups.hazirlanacak.length };
  // Bölüm seçilmemişse: seçim bekleyen varsa o, yoksa onaylanan, o da yoksa hazırlanacak.
  const current: PoolSection = section ?? (entries && readyCount !== null ? initialSection({ waiting: counts.secim, ready: counts.onayli, todo: counts.hazirlanacak }) : 'secim');

  /** Önceki sürümden kalan görselleri denetler; ilgisiz olanlar silinip yeniden üretilir. */
  const runAudit = async () => {
    setAudit('Denetleniyor…');
    try {
      const r = await auditExistingImages(db, (done, total) => setAudit(`Denetleniyor… ${done}/${total}`));
      engine.touch();
      setUnchecked((await getUncheckedItems(db)).length);
      if (r.stopped) Alert.alert('Denetim tamamlanamadı', r.stopped);
      else {
        Alert.alert(
          'Denetim tamamlandı',
          r.removed > 0
            ? `${r.checked} görsel denetlendi, konuyla ilgisiz bulunan ${r.removed} görsel silindi. Yerlerine denetlenmiş yeni görseller üretilecek.`
            : `${r.checked} görsel denetlendi; hepsi konuyla uyumlu.`,
        );
        if (r.removed > 0) engine.start();
      }
    } finally {
      setAudit(null);
    }
  };

  const open = (e: PoolEntry) => router.push({ pathname: '/havuz/[key]', params: { key: e.key } });

  const dayList = (list: PoolEntry[]) => (
    <View style={{ gap: t.spacing.sm + 2 }}>
      {list.map((e) => (
        <DayRow
          key={e.key}
          occurrence={e.occurrence}
          today={today}
          status={entryBadge(e, es)}
          note={e.items.length > 0 && !e.selected ? `${e.items.length} alternatif` : undefined}
          onPress={() => open(e)}
        />
      ))}
    </View>
  );

  const subtitle =
    entries === null
      ? 'Yükleniyor…'
      : [counts.secim > 0 ? `${counts.secim} seçim bekliyor` : '', counts.onayli > 0 ? `${counts.onayli} onaylı` : '', counts.hazirlanacak > 0 ? `${counts.hazirlanacak} hazırlanacak` : '']
          .filter(Boolean)
          .join(' · ') || 'Önümüzdeki 30 günün içerikleri';

  return (
    <Screen
      title="İçerik Havuzu"
      subtitle={subtitle}
      hasTabBar
      headerRight={<IconButton icon="calendar" label="Aylık takvim" onPress={() => router.push('/takvim')} />}
    >
      <View style={{ gap: t.spacing.lg }}>
        <SegmentedControl
          options={POOL_SECTIONS.map((s) => ({ value: s, label: SECTION_LABELS[s], count: entries === null ? undefined : counts[s] }))}
          value={current}
          onChange={setSection}
          accessibilityLabel="Havuz bölümü"
        />

        {entries === null ? (
          <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.huge }} />
        ) : current === 'onayli' ? (
          <ReadyList onChange={loadReady} />
        ) : current === 'secim' ? (
          <View style={{ gap: t.spacing.lg }}>
            {unchecked > 0 ? (
              <Card style={{ gap: t.spacing.sm, backgroundColor: t.colors.warningSoft }}>
                <AppText variant="label">Denetlenmemiş görseller</AppText>
                <AppText variant="caption" color="text">
                  Havuzda önceki sürümden kalan {unchecked} görsel konuyla uyumu açısından denetlenmedi. Denetleyince ilgisiz olanlar silinir ve yerlerine denetlenmiş yenileri üretilir.
                </AppText>
                <Button title={audit ?? 'Şimdi denetle'} size="small" loading={!!audit} onPress={runAudit} />
              </Card>
            ) : null}
            {bulkReady >= 2 ? (
              <Button title={`Toplu hazırla · ${bulkReady} gün hazır`} icon="check" variant="secondary" onPress={() => router.push('/toplu-hazirla')} />
            ) : null}
            {groups.secim.length === 0 ? (
              <EmptyState
                icon="grid"
                title="Seçim bekleyen içerik yok"
                message={
                  groups.hazirlanacak.length > 0
                    ? `${groups.hazirlanacak.length} günün görselleri hazırlanacak. Görseller hazır oldukça burada listelenir.`
                    : 'Önümüzdeki 30 günün içerikleri onaylandı.'
                }
                action={groups.hazirlanacak.length > 0 ? <Button title="Hazırlanacakları gör" variant="secondary" onPress={() => setSection('hazirlanacak')} /> : undefined}
              />
            ) : (
              dayList(groups.secim)
            )}
          </View>
        ) : (
          <View style={{ gap: t.spacing.lg }}>
            <ProductionCard />
            {groups.hazirlanacak.length === 0 ? (
              <EmptyState icon="check" title="Hazırlanacak gün yok" message="Önümüzdeki 30 günün bütün içeriklerinin görselleri hazır." />
            ) : (
              dayList(groups.hazirlanacak)
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: t.spacing.lg }}>
              <Pressable onPress={() => router.push('/gunler')} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
                <AppText variant="label" color="primary">
                  Tüm günler{data && data.disabled.size > 0 ? ` · ${data.disabled.size} kapalı` : ''}
                </AppText>
                <Icon name="chevronRight" size={16} color={t.colors.primary} strokeWidth={2} />
              </Pressable>
              <Pressable onPress={() => router.push('/gun/yeni')} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
                <Icon name="plus" size={16} color={t.colors.primary} strokeWidth={2} />
                <AppText variant="label" color="primary">
                  Özel gün ekle
                </AppText>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}
