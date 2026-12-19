import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, Screen } from '@/components';
import { getPosts } from '@/db/contentRepository';
import { getGlossaryAssignments, loadGlossaryReview, loadRound, loadTerms, startNewRound, type GlossaryReview } from '@/features/calendar/occurrences';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { missedLabel, type TermEntry } from '@/lib/glossary';
import { useTheme } from '@/theme';

export default function GlossaryListScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [dates, setDates] = useState<Map<string, string>>(new Map());
  const [posted, setPosted] = useState<Set<string>>(new Set());
  const [entries, setEntries] = useState<TermEntry[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [review, setReview] = useState<GlossaryReview | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [roundNo, setRoundNo] = useState(1);
  const [starting, setStarting] = useState(false);
  const engine = usePoolEngine();

  const load = useCallback(async () => {
    const [a, posts, list, rv, round] = await Promise.all([getGlossaryAssignments(db), getPosts(db), loadTerms(db), loadGlossaryReview(db), loadRound(db)]);
    setEntries(list);
    setRoundNo(round.n);
    // Yalnızca bu turdaki tarihler ve paylaşımlar gösterilir.
    const byTerm = new Map<string, string>();
    for (const [date, term] of a) if (date >= round.start) byTerm.set(term, date);
    setDates(byTerm);
    setPosted(new Set(posts.filter((p) => p.dayId.startsWith('sozluk-') && p.occStart >= round.start).map((p) => p.dayId.slice(7))));
    setReview(rv);
    // Varsayılan: paylaşılmayanlar seçili, bilerek çıkarılanlar seçili değil.
    setPick(new Set((rv?.missed ?? []).filter((m) => m.reason !== 'hidden').map((m) => m.termId)));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => {});
    }, [load]),
  );

  const begin = async () => {
    if (!review) return;
    const ids = review.missed.map((m) => m.termId).filter((id) => pick.has(id));
    setStarting(true);
    try {
      await startNewRound(db, ids);
      engine.touch();
      await load();
      Alert.alert('Yeni tur başladı', ids.length > 0 ? `${ids.length} terim yeni turun başına eklendi; ardından seri baştan devam eder.` : 'Seri baştan devam ediyor.');
    } finally {
      setStarting(false);
    }
  };

  const today = todayIso();
  const active = entries.filter((e) => !e.hidden);
  const hidden = entries.filter((e) => e.hidden);

  const renderList = (list: TermEntry[], numbered: boolean) => (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      {list.map((e, i) => {
        const g = e.term;
        const date = dates.get(g.id);
        const badge = posted.has(g.id)
          ? { label: 'Onaylandı', tone: 'success' as const }
          : e.hidden
            ? { label: 'Çıkarıldı', tone: 'neutral' as const }
            : date && date < today
              ? { label: 'Geçti', tone: 'neutral' as const }
              : date
                ? { label: formatLong(date, false), tone: 'info' as const }
                : null;
        return (
          <Pressable
            key={g.id}
            onPress={() => router.push({ pathname: '/sozluk/[id]', params: { id: g.id, start: date ?? '' } })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: t.spacing.md,
              paddingHorizontal: t.spacing.lg,
              paddingVertical: t.spacing.md,
              backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
              borderBottomWidth: i === list.length - 1 ? 0 : StyleSheet.hairlineWidth,
              borderBottomColor: t.colors.border,
            })}
          >
            {numbered ? (
              <AppText variant="label" color="textSecondary" style={{ width: 26 }}>
                {i + 1}
              </AppText>
            ) : null}
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{g.term}</AppText>
              {e.origin !== 'builtin' ? (
                <AppText variant="caption" color="textTertiary">
                  {e.origin === 'custom' ? 'Sizin eklediğiniz' : 'Düzenlendi'}
                </AppText>
              ) : null}
            </View>
            {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
            <Icon name="chevronRight" size={16} color={t.colors.textTertiary} strokeWidth={2} />
          </Pressable>
        );
      })}
    </Card>
  );

  return (
    <Screen title="Sigorta Sözlüğü" subtitle={`${active.length} terim${roundNo > 1 ? ` · ${roundNo}. tur` : ''} · seri bu sırayla ilerler${hidden.length ? ` · ${hidden.length} çıkarıldı` : ''}`} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        {review ? (
          <Card style={{ gap: t.spacing.md, borderWidth: 1, borderColor: t.colors.warning }}>
            <AppText variant="label">Seri bitti: yeni tur öncesi kontrol</AppText>
            <AppText variant="caption" color="textSecondary">
              Bu turdaki terimlerin hepsine tarih verildi. Yeni tur başlamadan önce gözden kaçanlara bakın. İşaretlediğiniz terimler yeni turun başına eklenir (ilk haftalarda paylaşılır), sonra seri baştan devam eder. Başlatana kadar yeni sözlük günü planlanmaz.
            </AppText>
            {review.missed.map((m) => {
              const term = entries.find((e) => e.term.id === m.termId)?.term;
              if (!term) return null;
              const on = pick.has(m.termId);
              return (
                <Pressable
                  key={m.termId}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() =>
                    setPick((prev) => {
                      const n = new Set(prev);
                      if (n.has(m.termId)) n.delete(m.termId);
                      else n.add(m.termId);
                      return n;
                    })
                  }
                  style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md }}
                >
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 5,
                      borderWidth: 1.5,
                      borderColor: on ? t.colors.primary : t.colors.textTertiary,
                      backgroundColor: on ? t.colors.primary : 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {on ? <Icon name="check" size={15} color={t.colors.onPrimary} strokeWidth={3} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong">{term.term}</AppText>
                    <AppText variant="caption" color="textSecondary">
                      {missedLabel(m)}
                      {m.date ? ` · ${formatLong(m.date, false)}` : ''}
                    </AppText>
                  </View>
                </Pressable>
              );
            })}
            <Button
              title={pick.size > 0 ? `Yeni turu başlat (${pick.size} terim başa)` : 'Eklemeden yeni turu başlat'}
              loading={starting}
              onPress={() => begin().catch(() => {})}
            />
          </Card>
        ) : null}
        <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button title="Terim ekle" icon="plus" variant="secondary" onPress={() => router.push('/sozluk/duzenle')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Seri ayarları" icon="calendar" variant="secondary" onPress={() => router.push({ pathname: '/icerik/[section]', params: { section: 'sozluk' } })} />
          </View>
        </View>
        {renderList(active, true)}
        <AppText variant="caption" color="textSecondary">
          Bir terimi açıp “Seriden çıkar” diyebilir ya da açıklamasını düzenleyebilirsiniz. Eklediğiniz terimler serinin sonuna girer.
        </AppText>
        {hidden.length > 0 ? (
          <>
            <Button
              title={showHidden ? 'Çıkarılan terimleri gizle' : `Çıkarılan terimler (${hidden.length})`}
              variant="ghost"
              onPress={() => setShowHidden((v) => !v)}
            />
            {showHidden ? renderList(hidden, false) : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}
