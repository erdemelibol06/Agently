import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, Screen } from '@/components';
import { getPosts } from '@/db/contentRepository';
import { getGlossaryAssignments, loadTerms } from '@/features/calendar/occurrences';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import type { TermEntry } from '@/lib/glossary';
import { useTheme } from '@/theme';

export default function GlossaryListScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [dates, setDates] = useState<Map<string, string>>(new Map());
  const [posted, setPosted] = useState<Set<string>>(new Set());
  const [entries, setEntries] = useState<TermEntry[]>([]);
  const [showHidden, setShowHidden] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [a, posts, list] = await Promise.all([getGlossaryAssignments(db), getPosts(db), loadTerms(db)]);
        setEntries(list);
        const byTerm = new Map<string, string>();
        for (const [date, term] of a) byTerm.set(term, date);
        setDates(byTerm);
        setPosted(new Set(posts.filter((p) => p.dayId.startsWith('sozluk-')).map((p) => p.dayId.slice(7))));
      })();
    }, [db]),
  );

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
    <Screen title="Sigorta Sözlüğü" subtitle={`${active.length} terim · seri bu sırayla ilerler${hidden.length ? ` · ${hidden.length} çıkarıldı` : ''}`} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button title="Terim ekle" icon="plus" variant="secondary" onPress={() => router.push('/sozluk/duzenle')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Seri ayarları" icon="calendar" variant="secondary" onPress={() => router.push({ pathname: '/ayarlar/[section]', params: { section: 'sozluk' } })} />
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
