import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button } from '@/components';
import { Panel } from '@/features/dashboard/Panel';
import { todayIso } from '@/lib/calendar/engine';
import { mediaUri } from '@/lib/media';
import { anniversaryLabel, daysUntilAnniversary, groupPastPosts, pastDate, upcomingPast, WEEK_DAYS, yearsAgo, type PastGroup } from '@/lib/social/history';
import { useTheme } from '@/theme';
import { listPastPosts, scanUpcomingPast, type PastPost } from './historyService';

/**
 * "Geçmişte bu hafta": önceki yıllarda bugünden itibaren 7 gün içindeki günlerde paylaşılanlar (en yakın gün önce).
 * Aynı paylaşımın Facebook ve Instagram kayıtları tek kartta. Açılır/kapanır panel (varsayılan kapalı).
 * Geçmiş yılların bu dönemi indirilmemişse otomatik taranır (günde bir kez). Gösterilecek bir şey yoksa hiç görünmez.
 */
export function OnThisDayCard({ open, onToggle, showAll = true }: { open: boolean; onToggle: () => void; showAll?: boolean }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [items, setItems] = useState<PastGroup<PastPost>[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const load = () =>
        listPastPosts(db)
          .then((all) => alive && setItems(upcomingPast(groupPastPosts(all), todayIso(), WEEK_DAYS)))
          .catch(() => alive && setItems(null));
      load();
      scanUpcomingPast(db)
        .then((r) => (r.added > 0 ? load() : undefined))
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [db]),
  );

  if (!items || items.length === 0) return null;
  const today = todayIso();
  const name = (pl: string) => (pl === 'instagram' ? 'Instagram' : 'Facebook');

  return (
    <Panel icon="calendar" title="Geçmişte bu hafta" summary={`${items.length} paylaşım · önümüzdeki ${WEEK_DAYS} gün`} open={open} onToggle={onToggle}>
      <AppText variant="caption" color="textSecondary">
        Önceki yıllarda önümüzdeki {WEEK_DAYS} güne denk gelen paylaşımlarınız. Dokunup yeniden paylaşabilir ya da planlayabilirsiniz.
      </AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.md }}>
        {items.map((g) => {
          const p = g.primary;
          const when = anniversaryLabel(daysUntilAnniversary(g.createdAt, today));
          return (
            <Pressable
              key={g.key}
              onPress={() => router.push({ pathname: '/gecmis/[id]', params: { id: p.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${when}, ${yearsAgo(g.createdAt, today)}, ${pastDate(g.createdAt)}, ${g.platforms.map(name).join(' ve ')}`}
              style={({ pressed }) => ({ width: 120, gap: 2, opacity: pressed ? 0.8 : 1 })}
            >
              <View style={{ width: 120, height: 150, borderRadius: t.radius.md, overflow: 'hidden', backgroundColor: t.colors.surfaceMuted, justifyContent: 'center' }}>
                {p.files[0] ? (
                  <Image source={{ uri: mediaUri(p.files[0]) }} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} contentFit="cover" />
                ) : (
                  <AppText variant="caption" color="textSecondary" numberOfLines={5} style={{ padding: 8 }}>
                    {p.body}
                  </AppText>
                )}
              </View>
              <AppText variant="caption" style={{ fontFamily: t.fonts.semibold, marginTop: 2 }} numberOfLines={1}>
                {when} · {yearsAgo(g.createdAt, today)}
              </AppText>
              <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                {pastDate(g.createdAt, true)}
              </AppText>
              <AppText variant="caption" color="textTertiary" numberOfLines={1}>
                {g.platforms.map(name).join(' · ')}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
      {showAll ? <Button title="Tüm geçmiş paylaşımlar" variant="ghost" size="small" icon="chevronRight" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/gecmis')} /> : null}
    </Panel>
  );
}
