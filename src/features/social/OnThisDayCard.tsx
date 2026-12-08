import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button } from '@/components';
import { Panel } from '@/features/dashboard/Panel';
import { todayIso } from '@/lib/calendar/engine';
import { mediaUri } from '@/lib/media';
import { onThisDay, pastDate, yearsAgo } from '@/lib/social/history';
import { useTheme } from '@/theme';
import { listPastPosts, type PastPost } from './historyService';

/**
 * "Geçmişte bugün": önceki yıllarda bugün (yoksa bu hafta) paylaşılanlar. Açılır/kapanır panel (varsayılan kapalı).
 * Dokununca ayrıntı açılır; oradan yeniden paylaşılabilir ya da planlanabilir. Gösterilecek bir şey yoksa hiç görünmez.
 */
export function OnThisDayCard({ open, onToggle, showAll = true }: { open: boolean; onToggle: () => void; showAll?: boolean }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [data, setData] = useState<{ items: PastPost[]; exact: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      listPastPosts(db)
        .then((all) => {
          const r = onThisDay(all, todayIso());
          setData({ items: r.exact.length > 0 ? r.exact : r.near, exact: r.exact.length > 0 });
        })
        .catch(() => setData(null));
    }, [db]),
  );

  if (!data || data.items.length === 0) return null;
  const today = todayIso();

  return (
    <Panel
      icon="calendar"
      title={data.exact ? 'Geçmişte bugün' : 'Geçmişte bu hafta'}
      summary={`${data.items.length} paylaşım · ${yearsAgo(data.items[0].createdAt, today)}`}
      open={open}
      onToggle={onToggle}
    >
      <AppText variant="caption" color="textSecondary">
        Önceki yıllarda bu tarihlerde paylaştıklarınız. Dokunup yeniden paylaşabilir ya da planlayabilirsiniz.
      </AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.md }}>
        {data.items.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => router.push({ pathname: '/gecmis/[id]', params: { id: p.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${yearsAgo(p.createdAt, today)}, ${pastDate(p.createdAt)}`}
            style={({ pressed }) => ({ width: 120, gap: 4, opacity: pressed ? 0.8 : 1 })}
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
            <AppText variant="caption" style={{ fontFamily: t.fonts.semibold }}>
              {yearsAgo(p.createdAt, today)}
            </AppText>
            <AppText variant="caption" color="textSecondary" numberOfLines={1}>
              {pastDate(p.createdAt, true)} · {p.platform === 'instagram' ? 'Instagram' : 'Facebook'}
            </AppText>
          </Pressable>
        ))}
      </ScrollView>
      {showAll ? <Button title="Tüm geçmiş paylaşımlar" variant="ghost" size="small" icon="chevronRight" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/gecmis')} /> : null}
    </Panel>
  );
}
