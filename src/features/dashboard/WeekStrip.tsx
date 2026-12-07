import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Icon } from '@/components';
import { MediaThumb } from '@/features/media/MediaThumb';
import type { PoolEntry } from '@/features/pool/usePoolData';
import { WEEKDAY_SHORT } from '@/lib/calendar/month';
import { WEEK_STATE_LABELS, weekStrip, type WeekState } from '@/lib/dashboard';
import { useTheme } from '@/theme';
import { Panel } from './Panel';

const CARD_W = 104;

/** Önümüzdeki 7 günün içerikleri küçük görsellerle; dokununca içerik ya da gün ekranı açılır. */
export function WeekStrip({ entries, today, open, onToggle }: { entries: PoolEntry[]; today: string; open: boolean; onToggle: () => void }) {
  const t = useTheme();
  const router = useRouter();
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const items = weekStrip(
    entries.map((e) => ({ key: e.key, start: e.occurrence.start, name: e.occurrence.name, postId: e.post?.id ?? null, postStatus: e.post?.status ?? null, itemCount: e.items.length })),
    today,
  );
  const colors: Record<WeekState, string> = { shared: t.colors.success, ready: t.colors.primary, waiting: t.colors.warning, todo: t.colors.textTertiary };
  const ready = items.filter((i) => i.state === 'ready' || i.state === 'shared').length;
  const summary = items.length === 0 ? 'Bu hafta içerik yok' : `${items.length} içerik · ${ready} onaylandı`;
  const dayLabel = (iso: string) => {
    if (iso === today) return 'Bugün';
    const [y, m, d] = iso.split('-').map(Number);
    const wd = (new Date(y, m - 1, d).getDay() + 6) % 7;
    return `${WEEKDAY_SHORT[wd]} ${d}`;
  };

  return (
    <Panel icon="calendar" title="Bu hafta" summary={summary} open={open} onToggle={onToggle}>
      {items.length === 0 ? (
        <AppText variant="caption" color="textSecondary">
          Önümüzdeki 7 günde içerik yok. Ürünler ya da Sözlük'ten içerik ekleyebilirsiniz.
        </AppText>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -(t.spacing.md + 2) }} contentContainerStyle={{ paddingHorizontal: t.spacing.md + 2, gap: t.spacing.sm }}>
          {items.map((i) => {
            const e = byKey.get(i.key);
            const media = e?.post ? { fileName: e.post.fileName, kind: e.post.kind, thumbFile: e.post.thumbFile } : e && (e.selected ?? e.items[0]);
            return (
              <Pressable
                key={i.key}
                onPress={() =>
                  i.postId !== null ? router.push({ pathname: '/hazir/[id]', params: { id: String(i.postId) } }) : router.push({ pathname: '/havuz/[key]', params: { key: i.key } })
                }
                accessibilityRole="button"
                accessibilityLabel={`${dayLabel(i.start)}, ${i.name}, ${WEEK_STATE_LABELS[i.state]}`}
                style={({ pressed }) => ({ width: CARD_W, gap: 4, opacity: pressed ? 0.7 : 1 })}
              >
                {media ? (
                  <MediaThumb fileName={media.fileName} kind={media.kind} thumbFile={media.thumbFile} style={{ width: CARD_W, height: (CARD_W * 5) / 4, borderRadius: 10, backgroundColor: t.colors.surfaceMuted }} />
                ) : (
                  <View style={{ width: CARD_W, height: (CARD_W * 5) / 4, borderRadius: 10, backgroundColor: t.colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="image" size={22} color={t.colors.textTertiary} />
                  </View>
                )}
                <AppText variant="caption" color={i.start === today ? 'primary' : 'textSecondary'} style={{ fontFamily: t.fonts.semibold }}>
                  {dayLabel(i.start)}
                </AppText>
                <AppText variant="caption" numberOfLines={2} style={{ minHeight: 32 }}>
                  {i.name}
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors[i.state] }} />
                  <AppText variant="caption" color="textTertiary" numberOfLines={1} style={{ fontSize: 11 }}>
                    {WEEK_STATE_LABELS[i.state]}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </Panel>
  );
}
