import { isStoryDay } from '@/lib/weeklyStories';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, Icon, IconButton, Screen } from '@/components';
import { getPosts, type Post } from '@/db/contentRepository';
import { isGlossaryDay, loadOccurrences } from '@/features/calendar/occurrences';
import { productOf } from '@/features/products/productService';
import { listPastPosts, type PastPost } from '@/features/social/historyService';
import { groupPastPosts, pastLocalDay, yearsAgo } from '@/lib/social/history';
import { PRODUCTION_DAYS } from '@/lib/pool/plan';
import { addDays, formatLong, todayIso, type Occurrence } from '@/lib/calendar/engine';
import { crowdedDays, daysInMonth, EMPTY_MARKS, emptyDays, isoOf, MONTH_NAMES, monthGrid, monthMarks, shiftMonth, WEEKDAY_SHORT } from '@/lib/calendar/month';
import { useTheme } from '@/theme';

/** Aylık takvim: onaylanan paylaşımlar, paylaşılanlar ve sıradaki özel günler tek bakışta. */

/** Takvim noktası ve açıklaması (her çizimde yeniden yaratılmasın diye bileşen dışında). */
function Dot({ color }: { color: string }) {
  return <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />;
}
function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Dot color={color} />
      <AppText variant="caption" color="textSecondary">
        {label}
      </AppText>
    </View>
  );
}

export default function MonthScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const today = todayIso();
  const [ym, setYm] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }));
  const [selected, setSelected] = useState<string>(today);
  const [occ, setOcc] = useState<Occurrence[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [past, setPast] = useState<PastPost[]>([]);

  const load = useCallback(async () => {
    const from = isoOf(ym.year, ym.month, 1);
    const [o, p, h] = await Promise.all([loadOccurrences(db, from, daysInMonth(ym.year, ym.month)).catch(() => []), getPosts(db), listPastPosts(db).catch(() => [])]);
    setOcc(o);
    setPosts(p);
    setPast(h);
  }, [db, ym]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const marks = useMemo(() => {
    const keys = new Set(posts.map((p) => `${p.dayId}@${p.occStart}`));
    return monthMarks(
      // Geçmişte kalan ve hazırlanmamış özel günler gösterilmez.
      occ.filter((o) => o.start >= today).map((o) => ({ dayId: o.dayId, name: o.name, start: o.start, end: o.end })),
      posts.map((p) => ({ id: p.id, name: p.name, scheduledAt: p.scheduledAt, status: p.status })),
      keys,
    );
  }, [occ, posts, today]);

  // Facebook/Instagram'daki geçmiş paylaşımlar kendi günlerine; seçili günde önceki yıllarda aynı gün paylaşılanlar da listelenir.
  const pastByDay = useMemo(() => {
    const m = new Map<string, PastPost[]>();
    for (const p of past) {
      const d = pastLocalDay(p.createdAt);
      m.set(d, [...(m.get(d) ?? []), p]);
    }
    return m;
  }, [past]);
  const pastOn = (iso: string) => pastByDay.get(iso) ?? [];
  const pastYears = (iso: string) => past.filter((p) => {
    const d = pastLocalDay(p.createdAt);
    return d.slice(5) === iso.slice(5) && d.slice(0, 4) < iso.slice(0, 4);
  });

  const prefix = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
  const crowded = crowdedDays(marks).filter((d) => d.startsWith(prefix));
  const empty = emptyDays(ym.year, ym.month, marks, today);
  const weeks = monthGrid(ym.year, ym.month);
  const sel = marks.get(selected) ?? EMPTY_MARKS;
  const go = (delta: number) => {
    const next = shiftMonth(ym.year, ym.month, delta);
    setYm(next);
    setSelected(next.year === Number(today.slice(0, 4)) && next.month === Number(today.slice(5, 7)) ? today : isoOf(next.year, next.month, 1));
  };

  // Havuz önümüzdeki 30 günü gösterir; daha ileri günler kendi ekranında açılır.
  const openDay = (d: { dayId: string; start: string; end: string }) => {
    if (d.start <= addDays(today, PRODUCTION_DAYS) || isStoryDay(d.dayId)) router.push({ pathname: '/havuz/[key]', params: { key: `${d.dayId}@${d.start}` } });
    else if (productOf(d.dayId)) router.push({ pathname: '/urunler/[id]', params: { id: productOf(d.dayId)!.product.id } });
    else if (isGlossaryDay(d.dayId)) router.push({ pathname: '/sozluk/[id]', params: { id: d.dayId.slice('sozluk-'.length), start: d.start } });
    else router.push({ pathname: '/gun/[id]', params: { id: d.dayId, start: d.start, end: d.end } });
  };


  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader>
        <View style={{ gap: t.spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <IconButton icon="chevronLeft" label="Önceki ay" onPress={() => go(-1)} />
            <AppText variant="title" accessibilityRole="header">
              {MONTH_NAMES[ym.month - 1]} {ym.year}
            </AppText>
            <IconButton icon="chevronRight" label="Sonraki ay" onPress={() => go(1)} />
          </View>

          <Card padded={false} style={{ padding: t.spacing.sm }}>
            <View style={{ flexDirection: 'row' }}>
              {WEEKDAY_SHORT.map((w) => (
                <AppText key={w} variant="caption" color="textSecondary" style={{ flex: 1, textAlign: 'center', paddingVertical: 6 }}>
                  {w}
                </AppText>
              ))}
            </View>
            {weeks.map((week, wi) => (
              <View key={wi} style={{ flexDirection: 'row' }}>
                {week.map((iso, di) => {
                  if (!iso) return <View key={di} style={{ flex: 1, height: 52 }} />;
                  const m = marks.get(iso) ?? EMPTY_MARKS;
                  const on = iso === selected;
                  const isToday = iso === today;
                  const past = iso < today;
                  const busy = m.planned.length + m.shared.length >= 2;
                  return (
                    <Pressable
                      key={di}
                      onPress={() => setSelected(iso)}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatLong(iso)}: ${m.planned.length} planlı, ${m.shared.length} paylaşıldı, ${m.days.length} özel gün${pastOn(iso).length ? `, ${pastOn(iso).length} geçmiş paylaşım` : ''}`}
                      accessibilityState={{ selected: on }}
                      style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                    >
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: on ? t.colors.text : 'transparent',
                          borderWidth: isToday && !on ? 1.5 : 0,
                          borderColor: t.colors.primary,
                        }}
                      >
                        <AppText variant="label" style={{ color: on ? t.colors.background : past ? t.colors.textSecondary : t.colors.text }}>
                          {Number(iso.slice(8))}
                        </AppText>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 3, height: 6 }}>
                        {m.planned.length > 0 ? <Dot color={busy ? t.colors.warning : t.colors.primary} /> : null}
                        {m.shared.length > 0 ? <Dot color={t.colors.success} /> : null}
                        {m.days.length > 0 ? <Dot color={t.colors.textSecondary} /> : null}
                        {pastOn(iso).length > 0 ? <Dot color={t.colors.history} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </Card>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md, justifyContent: 'center' }}>
            <Legend color={t.colors.primary} label="Planlı" />
            <Legend color={t.colors.success} label="Paylaşıldı" />
            <Legend color={t.colors.textSecondary} label="Özel gün" />
            <Legend color={t.colors.warning} label="Aynı gün iki paylaşım" />
            {past.length > 0 ? <Legend color={t.colors.history} label="Geçmiş paylaşım" /> : null}
          </View>

          {crowded.length > 0 || empty > 0 ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
              <Icon name="info" size={20} color={t.colors.textSecondary} strokeWidth={2} />
              <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                {[
                  crowded.length > 0 ? `${crowded.map((d) => Number(d.slice(8))).join(', ')} ${MONTH_NAMES[ym.month - 1]} tarihlerinde aynı güne birden fazla paylaşım planlı.` : '',
                  empty > 0 ? `Bu ay ${empty} gün boş; Ürünler ya da Sözlük'ten içerik ekleyebilirsiniz.` : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              </AppText>
            </View>
          ) : null}

          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              {formatLong(selected)}
            </AppText>
            {sel.planned.length + sel.shared.length + sel.days.length + pastOn(selected).length + pastYears(selected).length === 0 ? (
              <Card>
                <AppText color="textSecondary">Bu gün için planlanmış bir şey yok.</AppText>
              </Card>
            ) : (
              <Card padded={false} style={{ overflow: 'hidden' }}>
                {[
                  ...sel.planned.map((p) => ({ key: `p${p.id}`, title: p.name, sub: `Planlı · ${p.scheduledAt.slice(11, 16)}`, color: t.colors.primary, onPress: () => router.push({ pathname: '/hazir/[id]', params: { id: String(p.id) } }) })),
                  ...sel.shared.map((p) => ({ key: `s${p.id}`, title: p.name, sub: 'Paylaşıldı', color: t.colors.success, onPress: () => router.push({ pathname: '/hazir/[id]', params: { id: String(p.id) } }) })),
                  ...sel.days.map((d) => ({ key: `d${d.dayId}`, title: d.name, sub: 'Henüz hazırlanmadı', color: t.colors.textSecondary, onPress: () => openDay(d) })),
                  // Aynı paylaşımın Facebook ve Instagram kayıtları tek satırda.
                  ...groupPastPosts([...pastOn(selected), ...pastYears(selected)]).map((g) => {
                    const p = g.primary;
                    return {
                      key: `h${g.key}`,
                      title: (p.body.split('\n').find((l) => l.trim()) ?? '').slice(0, 60) || 'Görsel paylaşım',
                      sub: `${g.platforms.map((pl) => (pl === 'instagram' ? 'Instagram' : 'Facebook')).join(' · ')} · ${pastLocalDay(p.createdAt) === selected ? 'geçmiş paylaşım' : `${yearsAgo(p.createdAt, selected)} bugün`}${p.isVideo ? '' : ' · yeniden paylaşılabilir'}`,
                      color: t.colors.history,
                      onPress: () => router.push({ pathname: '/gecmis/[id]', params: { id: p.id } }),
                    };
                  }),
                ].map((r, i, all) => (
                  <Pressable
                    key={r.key}
                    onPress={r.onPress}
                    accessibilityRole="button"
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: t.spacing.md,
                      padding: t.spacing.md,
                      borderBottomWidth: i === all.length - 1 ? 0 : 1,
                      borderBottomColor: t.colors.border,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Dot color={r.color} />
                    <View style={{ flex: 1 }}>
                      <AppText variant="label">{r.title}</AppText>
                      <AppText variant="caption" color="textSecondary">
                        {r.sub}
                      </AppText>
                    </View>
                    <Icon name="chevronRight" size={16} color={t.colors.textSecondary} />
                  </Pressable>
                ))}
              </Card>
            )}
          </View>
        </View>
      </Screen>
    </>
  );
}
