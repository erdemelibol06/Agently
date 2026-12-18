import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, LayoutAnimation, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, EmptyState, Icon, Screen, SegmentedControl, useLayout } from '@/components';
import { historyState, listPastPosts, repairFacebookDuplicates, scanUpcomingPast, syncPastPosts, type PastPost } from '@/features/social/historyService';
import { getMetaConfig } from '@/features/social/metaService';
import { OnThisDayCard } from '@/features/social/OnThisDayCard';
import { mediaUri } from '@/lib/media';
import type { MetaConfig } from '@/lib/social/meta';
import { anniversaryLabel, daysUntilAnniversary, groupPastPosts, pastDate, pastTime, UPCOMING_DAYS, upcomingPast, type PastGroup } from '@/lib/social/history';
import { todayIso } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';

type Filter = 'all' | 'instagram' | 'facebook';


/** İçerik > Geçmiş paylaşımlar: Facebook Sayfası ve Instagram'daki eski gönderiler (görsel, metin, hashtag). */
export default function PastPostsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { width } = useLayout();
  const [items, setItems] = useState<PastPost[] | null>(null);
  // "Geçmişte bu hafta" ve "Diğer paylaşımlar" kapalı gelir; dokununca açılır.
  const [dayOpen, setDayOpen] = useState(false);
  const [olderOpen, setOlderOpen] = useState(false);
  const [meta, setMeta] = useState<MetaConfig | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<'new' | 'older' | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const [canOlder, setCanOlder] = useState(false);

  const load = useCallback(async () => {
    const [list, m, st] = await Promise.all([listPastPosts(db).catch(() => [] as PastPost[]), getMetaConfig(db).catch(() => null), historyState(db).catch(() => ({ canLoadOlder: false }))]);
    setItems(list);
    setMeta(m);
    setCanOlder(st.canLoadOlder);
  }, [db]);

  // Eski sürümün çift indirdiği Facebook görsellerini bir kez temizler (bağlantı varsa).
  useEffect(() => {
    repairFacebookDuplicates(db)
      .then((n) => (n > 0 ? load() : undefined))
      .catch(() => {});
  }, [db, load]);

  // Geçmiş yılların önümüzdeki 30 gününe denk gelen paylaşımları otomatik getirir (günde bir kez).
  const [scanning, setScanning] = useState(false);
  const autoScan = useCallback(async () => {
    setScanning(true);
    try {
      const r = await scanUpcomingPast(db);
      if (r.added > 0) await load();
    } catch {
      // Bağlantı yoksa sonra yeniden denenir.
    } finally {
      setScanning(false);
    }
  }, [db, load]);

  useFocusEffect(
    useCallback(() => {
      load();
      autoScan();
    }, [load, autoScan]),
  );

  const sync = async (mode: 'new' | 'older') => {
    setBusy(mode);
    setMessage(null);
    setProgress(mode === 'new' ? 'Paylaşımlar alınıyor…' : 'Daha eski paylaşımlar alınıyor…');
    try {
      const r = await syncPastPosts(db, mode, (n) => setProgress(`${n} paylaşım alındı…`));
      if (mode === 'new') {
        // Geçmiş yılların yaklaşan 30 günü de yeniden taranır.
        setProgress('Geçmiş yıllardaki yaklaşan günler taranıyor…');
        const s2 = await scanUpcomingPast(db, { force: true, onProgress: (n) => setProgress(`Geçmiş yıllardan ${n} paylaşım alındı…`) });
        r.added += s2.added;
        r.errors.push(...s2.errors);
      }
      const text = r.added > 0 ? `${r.added} paylaşım eklendi.` : mode === 'new' ? 'Yeni paylaşım yok.' : 'Daha eski paylaşım bulunamadı.';
      setMessage(
        r.errors.length > 0
          ? {
              text: `${r.added > 0 ? `${text}\n` : ''}${r.errors.join('\n')}`,
              error: true,
            }
          : { text, error: false },
      );
      await load();
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  // Aynı paylaşımın Facebook ve Instagram kayıtları tek kartta.
  const groups = groupPastPosts(items ?? []);
  const shown = groups.filter((g) => filter === 'all' || g.platforms.includes(filter));
  // Öne çıkanlar: önceki yıllarda, bugünden itibaren 30 gün içindeki bir güne denk gelen paylaşımlar; en yakın gün önce.
  const today = todayIso();
  const upcoming = upcomingPast(shown, today);
  const upcomingKeys = new Set(upcoming.map((g) => g.key));
  // Diğerleri: yeniden eskiye.
  const older = shown.filter((g) => !upcomingKeys.has(g.key)).sort((a, b) => pastTime(b.createdAt) - pastTime(a.createdAt));
  const count = (pl: Filter) => groups.filter((g) => pl === 'all' || g.platforms.includes(pl)).length;
  const gap = t.spacing.md;
  const colW = (width - t.sizes.screenPadding * 2 - gap) / 2;
  const toggleOlder = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOlderOpen((v) => !v);
  };

  const card = (g: PastGroup<PastPost>, hint?: string) => {
    const p = g.primary;
    const names = g.platforms.map((pl) => (pl === 'instagram' ? 'Instagram' : 'Facebook'));
    return (
      <Pressable
        key={g.key}
        accessibilityRole="button"
        accessibilityLabel={`${names.join(' ve ')} paylaşımı, ${pastDate(g.createdAt)}`}
        onPress={() => router.push({ pathname: '/gecmis/[id]', params: { id: p.id } })}
        style={({ pressed }) => ({ width: colW, opacity: pressed ? 0.85 : 1 })}
      >
        <View
          style={{
            width: colW,
            aspectRatio: 4 / 5,
            borderRadius: t.radius.md,
            overflow: 'hidden',
            backgroundColor: t.colors.surfaceMuted,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {p.files[0] ? (
            <Image
              source={{ uri: mediaUri(p.files[0]) }}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
              }}
              contentFit="cover"
            />
          ) : (
            <AppText variant="caption" color="textSecondary" style={{ padding: t.spacing.md }} numberOfLines={6}>
              {p.body || 'Görselsiz gönderi'}
            </AppText>
          )}
          {p.isVideo ? (
            <View
              style={{
                position: 'absolute',
                right: 8,
                top: 8,
                backgroundColor: 'rgba(0,0,0,0.55)',
                borderRadius: 999,
                padding: 6,
              }}
            >
              <Icon name="play" size={14} color="#FFFFFF" strokeWidth={2} />
            </View>
          ) : p.files.length > 1 ? (
            <View
              style={{
                position: 'absolute',
                right: 8,
                top: 8,
                backgroundColor: 'rgba(0,0,0,0.55)',
                borderRadius: 999,
                paddingHorizontal: 8,
                paddingVertical: 3,
              }}
            >
              <AppText variant="caption" style={{ color: '#FFFFFF' }}>
                1/{p.files.length}
              </AppText>
            </View>
          ) : null}
        </View>
        <AppText variant="caption" color="textSecondary" numberOfLines={1} style={{ marginTop: t.spacing.xs }}>
          {pastDate(g.createdAt, true)}
          {hint ? ` · ${hint}` : ''}
        </AppText>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 4,
            marginTop: 4,
          }}
        >
          {g.platforms.map((pl) => (
            <Badge key={pl} label={pl === 'instagram' ? 'Instagram' : 'Facebook'} tone={pl === 'instagram' ? 'warning' : 'info'} />
          ))}
        </View>
      </Pressable>
    );
  };

  const grid = (list: PastGroup<PastPost>[]) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{list.map((g) => card(g))}</View>;

  return (
    <Screen title="Geçmiş paylaşımlar" subtitle="Facebook ve Instagram'daki eski gönderileriniz" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        {items === null ? (
          // Bağlantı bilgisi okunmadan "Facebook bağlı değil" görünmesin.
          <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.xl }} />
        ) : !meta?.pageId ? (
          <EmptyState
            icon="share"
            title="Facebook bağlı değil"
            message="Geçmiş paylaşımlarınızı getirmek için önce Facebook Sayfanızı (ve Instagram işletme hesabınızı) bağlayın."
            action={<Button title="Hesabı bağla" onPress={() => router.push('/sosyal')} />}
          />
        ) : (
          <>
            <Card style={{ gap: t.spacing.md }}>
              <AppText variant="callout">
                {meta.igId
                  ? `${meta.pageName} Sayfası ve @${meta.igUsername ?? ''} hesabındaki gönderiler; görselleri, metinleri ve hashtagleriyle.`
                  : `${meta.pageName} Sayfasındaki gönderiler; görselleri, metinleri ve hashtagleriyle. (Instagram işletme hesabı bağlı değil.)`}
              </AppText>
              <Button
                title={items && items.length > 0 ? 'Yeni paylaşımları getir' : 'Paylaşımları getir'}
                icon="download"
                loading={busy === 'new'}
                disabled={busy !== null}
                onPress={() => sync('new')}
              />
              {progress ? (
                <AppText variant="caption" color="textSecondary">
                  {progress}
                </AppText>
              ) : null}
              {message ? (
                <AppText variant="caption" color={message.error ? 'danger' : 'textSecondary'}>
                  {message.text}
                </AppText>
              ) : null}
              <AppText variant="caption" color="textTertiary">
                Yalnızca gönderilerin kendisi alınır; yorumlar ve kişi bilgileri alınmaz. Görseller telefona kaydedilir.
              </AppText>
            </Card>

            <OnThisDayCard open={dayOpen} onToggle={() => setDayOpen((v) => !v)} showAll={false} />
            {items && items.length > 0 ? (
              <>
                <SegmentedControl
                  options={[
                    { value: 'all', label: `Tümü (${count('all')})` },
                    {
                      value: 'instagram',
                      label: `Instagram (${count('instagram')})`,
                    },
                    {
                      value: 'facebook',
                      label: `Facebook (${count('facebook')})`,
                    },
                  ]}
                  value={filter}
                  onChange={setFilter}
                  accessibilityLabel="Hesap"
                />
                <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                  Önümüzdeki {UPCOMING_DAYS} gün · geçmiş yıllar ({upcoming.length})
                </AppText>
                {upcoming.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{upcoming.map((g) => card(g, anniversaryLabel(daysUntilAnniversary(g.createdAt, today))))}</View>
                ) : (
                  <AppText variant="caption" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                    {scanning ? 'Geçmiş yıllardaki paylaşımlar taranıyor…' : `Geçmiş yıllarda önümüzdeki ${UPCOMING_DAYS} güne denk gelen paylaşım yok.`}
                  </AppText>
                )}
                {scanning && upcoming.length > 0 ? (
                  <AppText variant="caption" color="textTertiary" style={{ paddingHorizontal: t.spacing.xs }}>
                    Geçmiş yıllardaki paylaşımlar taranıyor…
                  </AppText>
                ) : null}
                {older.length > 0 ? (
                  <View style={{ gap: t.spacing.md }}>
                    <Pressable
                      onPress={toggleOlder}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: olderOpen }}
                      accessibilityLabel={`Diğer paylaşımlar, ${older.length} paylaşım`}
                      hitSlop={8}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: t.spacing.xs,
                        paddingHorizontal: t.spacing.xs,
                        paddingVertical: t.spacing.xs,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <AppText variant="overline" color="textSecondary" style={{ flex: 1 }}>
                        Diğer paylaşımlar ({older.length})
                      </AppText>
                      <Icon name={olderOpen ? 'chevronUp' : 'chevronDown'} size={18} color={t.colors.textSecondary} strokeWidth={2} />
                    </Pressable>
                    {olderOpen ? grid(older) : null}
                  </View>
                ) : null}
                {canOlder ? <Button title="Daha eski paylaşımları getir" variant="secondary" loading={busy === 'older'} disabled={busy !== null} onPress={() => sync('older')} /> : null}
              </>
            ) : items ? (
              <EmptyState icon="image" title="Henüz paylaşım yok" message={'"Paylaşımları getir"e basın; son paylaşımlarınız buraya gelir.'} />
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}

export { AppErrorBoundary as ErrorBoundary } from '@/features/web/AppErrorBoundary';
