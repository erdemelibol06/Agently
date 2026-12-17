import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button } from '@/components';
import { CATEGORY_LABELS } from '@/features/calendar/definitions';
import { reach, summarize, type StatRow } from '@/lib/social/stats';
import { templateName as nameOfTemplate } from '@/lib/templates/templates';
import { useTheme } from '@/theme';
import { Panel } from './Panel';
import { MediaThumb } from '@/features/media/MediaThumb';

const fmt = (n: number) => Math.round(n).toLocaleString('tr-TR');
const categoryName = (id: string) => (id === 'kampanya' ? 'Dönemsel kampanya' : id === 'reklam' ? 'Reklam' : id === 'gecmis' ? 'Yeniden paylaşım' : (CATEGORY_LABELS[id] ?? id));
const templateName = nameOfTemplate;

/** Paylaşımların performans özeti; ayrıntılar Performans ekranında. */
export function PerformancePanel({ rows, connected, open, onToggle }: { rows: StatRow[]; connected: boolean; open: boolean; onToggle: () => void }) {
  const t = useTheme();
  const router = useRouter();
  const s = summarize(rows);
  const summary = !connected ? 'Hesap bağlı değil' : s.measured === 0 ? 'Henüz ölçülen paylaşım yok' : `${s.measured} paylaşım · ortalama ${fmt(s.avgEngagement)} etkileşim`;
  const bestCategory = s.byCategory[0];
  const bestTemplate = s.byTemplate[0];

  return (
    <Panel icon="chart" title="Paylaşım performansı" summary={summary} open={open} onToggle={onToggle}>
      {!connected ? (
        <>
          <AppText variant="caption" color="textSecondary">
            Beğeni, yorum ve erişim sayılarını görmek için Facebook Sayfanızı ve Instagram işletme hesabınızı bağlayın. Yalnızca uygulamadan yayınlanan paylaşımlar ölçülür.
          </AppText>
          <Button title="Hesapları bağla" variant="secondary" size="small" icon="share" onPress={() => router.push('/sosyal/facebook')} />
        </>
      ) : s.measured === 0 ? (
        <>
          <AppText variant="caption" color="textSecondary">
            Uygulamadan Facebook ya da Instagram'a gönderilen paylaşımların sayıları yayından sonra burada görünür.
          </AppText>
          <Button title="Sayıları kontrol et" variant="secondary" size="small" icon="refresh" onPress={() => router.push('/performans')} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            {[
              { label: 'ölçülen paylaşım', value: fmt(s.measured) },
              { label: 'ortalama etkileşim', value: fmt(s.avgEngagement) },
              { label: s.totalReach !== null ? 'toplam erişim' : 'toplam etkileşim', value: fmt(s.totalReach ?? s.totalEngagement) },
            ].map((x) => (
              <View key={x.label} style={{ flex: 1, gap: 2 }}>
                <AppText variant="title">{x.value}</AppText>
                <AppText variant="caption" color="textSecondary">
                  {x.label}
                </AppText>
              </View>
            ))}
          </View>

          <View>
            {s.top.slice(0, 3).map((r, i) => {
              const re = reach(r.stat);
              return (
                <View key={r.postId} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, paddingVertical: t.spacing.sm, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.colors.border }}>
                  <AppText variant="label" color="textSecondary" style={{ width: 16 }}>
                    {i + 1}
                  </AppText>
                  {r.media ? (
                    <MediaThumb fileName={r.media.fileName} kind={r.media.kind} thumbFile={r.media.thumbFile} style={{ width: 36, height: 45, borderRadius: 6, backgroundColor: t.colors.surfaceMuted }} />
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <AppText variant="label" numberOfLines={1}>
                      {r.name}
                    </AppText>
                    {re !== null ? (
                      <AppText variant="caption" color="textSecondary">
                        {fmt(re)} kişiye ulaştı
                      </AppText>
                    ) : null}
                  </View>
                  <AppText variant="label" color="primary">
                    {fmt(r.score)}
                  </AppText>
                </View>
              );
            })}
          </View>

          {bestCategory || bestTemplate ? (
            <AppText variant="caption" color="textSecondary">
              {[
                bestCategory ? `En çok etkileşim alan içerik türü: ${categoryName(bestCategory.key)}.` : '',
                bestTemplate ? `En başarılı şablon: ${templateName(bestTemplate.key)}.` : '',
              ]
                .filter(Boolean)
                .join(' ')}
            </AppText>
          ) : null}
          <Button title="Tüm analiz" variant="secondary" size="small" onPress={() => router.push('/performans')} />
        </>
      )}
    </Panel>
  );
}
