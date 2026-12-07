import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, Screen, SwitchRow } from '@/components';
import { CATEGORY_LABELS } from '@/features/calendar/definitions';
import { getMetaConfig } from '@/features/social/metaService';
import { getSmartTemplates, loadStatRows, refreshStats, setSmartTemplates, STATS_DAYS } from '@/features/social/statsService';
import { MONTH_NAMES } from '@/lib/calendar/month';
import { MIN_MEASURED_FOR_WEIGHTS, reach, summarize, templateWeights, type StatRow, type StatsSummary } from '@/lib/social/stats';
import { TEMPLATES } from '@/lib/templates/templates';
import { useTheme } from '@/theme';

const fmt = (n: number) => Math.round(n).toLocaleString('tr-TR');
const templateName = (id: string) => TEMPLATES.find((t) => t.id === id)?.name ?? id;
const categoryName = (id: string) => (id === 'kampanya' ? 'Dönemsel kampanya' : id === 'reklam' ? 'Reklam' : id === 'gecmis' ? 'Yeniden paylaşım' : (CATEGORY_LABELS[id] ?? id));
const monthName = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Paylaşım performansı: Facebook ve Instagram'daki beğeni, yorum, paylaşım ve erişim sayıları. */
export default function PerformanceScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [connected, setConnected] = useState<boolean | null>(null);
  const [rows, setRows] = useState<StatRow[]>([]);
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [smart, setSmart] = useState(true);

  const load = useCallback(async () => {
    const [cfg, r, s] = await Promise.all([getMetaConfig(db), loadStatRows(db), getSmartTemplates(db)]);
    setConnected(!!cfg);
    setRows(r);
    setSummary(summarize(r));
    setSmart(s);
  }, [db]);

  const refresh = useCallback(
    async (force: boolean) => {
      setBusy('Başlıyor…');
      setNote(null);
      try {
        const r = await refreshStats(db, { force, onProgress: (d, total) => setBusy(total ? `${Math.min(d + 1, total)}/${total} paylaşım` : 'Kontrol ediliyor…') });
        await load();
        if (r.connected) {
          const parts = [r.updated > 0 ? `${r.updated} paylaşımın sayıları güncellendi.` : 'Güncellenecek yeni sayı yok.'];
          if (r.failed > 0) parts.push(`${r.failed} paylaşım okunamadı (silinmiş olabilir).`);
          if (r.reachMissing) parts.push('Erişim sayıları için Otomatik paylaşım ekranında anahtarı read_insights ve instagram_manage_insights izinleriyle yenileyin.');
          setNote(parts.join(' '));
        }
      } catch (e) {
        setNote(`Sayılar alınamadı: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setBusy(null);
      }
    },
    [db, load],
  );

  useFocusEffect(
    useCallback(() => {
      // Ekran açılınca bayat sayılar arka planda yenilenir.
      load().then(() => refresh(false));
    }, [load, refresh]),
  );

  const weights = templateWeights(rows);
  const Stat = ({ label, value }: { label: string; value: string }) => (
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="title">{value}</AppText>
      <AppText variant="caption" color="textSecondary">
        {label}
      </AppText>
    </View>
  );
  const Bar = ({ label, avg, count, max }: { label: string; avg: number; count: number; max: number }) => (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="label">{label}</AppText>
        <AppText variant="caption" color="textSecondary">
          ort. {fmt(avg)} · {count} paylaşım
        </AppText>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: t.colors.surfaceMuted, overflow: 'hidden' }}>
        <View style={{ width: `${max > 0 ? Math.max(4, (avg / max) * 100) : 0}%`, height: 8, borderRadius: 4, backgroundColor: t.colors.primary }} />
      </View>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader>
        <View style={{ gap: t.spacing.xl }}>
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="title" accessibilityRole="header">
              Performans
            </AppText>
            <AppText color="textSecondary">
              Uygulamadan Facebook ve Instagram'a gönderilen son {STATS_DAYS} günün paylaşımları. Etkileşim puanı: beğeni + 2 × yorum + 3 × paylaşım.
            </AppText>
          </View>

          {connected === false ? (
            <Card style={{ gap: t.spacing.sm }}>
              <AppText variant="heading">Hesap bağlı değil</AppText>
              <AppText variant="caption" color="textSecondary">
                Sayıları görmek için Facebook Sayfanızı ve Instagram işletme hesabınızı bağlayın. Yalnızca uygulamadan yayınlanan paylaşımlar ölçülür.
              </AppText>
              <Button title="Otomatik paylaşımı aç" variant="secondary" icon="share" onPress={() => router.push('/sosyal/facebook')} />
            </Card>
          ) : null}

          {busy ? (
            <AppText variant="caption" color="textSecondary">
              Sayılar alınıyor · {busy}
            </AppText>
          ) : null}
          {note ? (
            <AppText variant="caption" color="textSecondary">
              {note}
            </AppText>
          ) : null}

          {summary && summary.measured > 0 ? (
            <>
              <Card style={{ flexDirection: 'row', gap: t.spacing.md }}>
                <Stat label="ölçülen paylaşım" value={fmt(summary.measured)} />
                <Stat label="ortalama etkileşim" value={fmt(summary.avgEngagement)} />
                <Stat label={summary.totalReach !== null ? 'toplam erişim' : 'toplam etkileşim'} value={fmt(summary.totalReach ?? summary.totalEngagement)} />
              </Card>

              {summary.byMonth.length >= 2 ? (
                <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
                  <Icon name="info" size={20} color={t.colors.textSecondary} strokeWidth={2} />
                  <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                    {monthName(summary.byMonth[0].month)}: ortalama {fmt(summary.byMonth[0].avg)} etkileşim ({summary.byMonth[0].count} paylaşım). {monthName(summary.byMonth[1].month)}: {fmt(summary.byMonth[1].avg)} (
                    {summary.byMonth[1].count} paylaşım).
                  </AppText>
                </View>
              ) : null}

              <View style={{ gap: t.spacing.sm }}>
                <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                  En çok etkileşim alanlar
                </AppText>
                <Card padded={false} style={{ overflow: 'hidden' }}>
                  {summary.top.map((r, i) => {
                    const re = reach(r.stat);
                    const detail = [
                      r.stat.fbReactions !== null ? `Facebook ${fmt(r.stat.fbReactions)} beğeni, ${fmt(r.stat.fbComments ?? 0)} yorum` : '',
                      r.stat.igLikes !== null ? `Instagram ${fmt(r.stat.igLikes)} beğeni, ${fmt(r.stat.igComments ?? 0)} yorum` : '',
                      re !== null ? `${fmt(re)} kişiye ulaştı` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <View
                        key={r.postId}
                        style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md, borderBottomWidth: i === summary.top.length - 1 ? 0 : 1, borderBottomColor: t.colors.border }}
                      >
                        <AppText variant="heading" color="textSecondary" style={{ width: 20 }}>
                          {i + 1}
                        </AppText>
                        <View style={{ flex: 1, gap: 2 }}>
                          <AppText variant="label">{r.name}</AppText>
                          <AppText variant="caption" color="textSecondary">
                            {detail}
                            {r.template ? ` · ${templateName(r.template)}` : ''}
                          </AppText>
                        </View>
                        <AppText variant="label" color="primary">
                          {fmt(r.score)}
                        </AppText>
                      </View>
                    );
                  })}
                </Card>
              </View>

              {summary.byTemplate.length > 0 ? (
                <View style={{ gap: t.spacing.sm }}>
                  <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                    Şablonlara göre
                  </AppText>
                  <Card style={{ gap: t.spacing.md }}>
                    {summary.byTemplate.slice(0, 8).map((g) => (
                      <Bar key={g.key} label={templateName(g.key)} avg={g.avg} count={g.count} max={summary.byTemplate[0].avg} />
                    ))}
                  </Card>
                </View>
              ) : null}

              {summary.byCategory.length > 0 ? (
                <View style={{ gap: t.spacing.sm }}>
                  <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                    İçerik türüne göre
                  </AppText>
                  <Card style={{ gap: t.spacing.md }}>
                    {summary.byCategory.map((g) => (
                      <Bar key={g.key} label={categoryName(g.key)} avg={g.avg} count={g.count} max={summary.byCategory[0].avg} />
                    ))}
                  </Card>
                </View>
              ) : null}
            </>
          ) : connected ? (
            <Card>
              <AppText color="textSecondary">Henüz ölçülen paylaşım yok. Uygulamadan Facebook ya da Instagram'a gönderilen paylaşımların sayıları yayından sonra burada görünür.</AppText>
            </Card>
          ) : null}

          <Card padded={false}>
            <SwitchRow
              title="Başarılı şablonları daha sık kullan"
              subtitle={
                Object.keys(weights).length > 0
                  ? 'Çeşitlilik açıkken etkileşimi yüksek şablonlar daha sık, düşük olanlar daha seyrek seçilir.'
                  : `En az ${MIN_MEASURED_FOR_WEIGHTS} ölçülmüş paylaşımdan sonra devreye girer. Şablon ayarlarında "çeşitlilik" açık olmalı.`
              }
              value={smart}
              onValueChange={async (v) => {
                setSmart(v);
                await setSmartTemplates(db, v);
              }}
              last
            />
          </Card>

          <Button title="Sayıları şimdi yenile" variant="secondary" icon="refresh" loading={!!busy} disabled={!connected} onPress={() => refresh(true)} />
        </View>
      </Screen>
    </>
  );
}
