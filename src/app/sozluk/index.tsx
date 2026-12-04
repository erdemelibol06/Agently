import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Card, Icon, Screen } from '@/components';
import { getPosts } from '@/db/contentRepository';
import { GLOSSARY, getGlossaryAssignments } from '@/features/calendar/occurrences';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';

export default function GlossaryListScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [dates, setDates] = useState<Map<string, string>>(new Map());
  const [posted, setPosted] = useState<Set<string>>(new Set());

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [a, posts] = await Promise.all([getGlossaryAssignments(db), getPosts(db)]);
        const byTerm = new Map<string, string>();
        for (const [date, term] of a) byTerm.set(term, date);
        setDates(byTerm);
        setPosted(new Set(posts.filter((p) => p.dayId.startsWith('sozluk-')).map((p) => p.dayId.slice(7))));
      })();
    }, [db]),
  );

  const today = todayIso();
  return (
    <Screen title="Sigorta Sözlüğü" subtitle={`${GLOSSARY.length} terim · seri bu sırayla ilerler`} hasNativeHeader>
      <Card padded={false} style={{ overflow: 'hidden' }}>
        {GLOSSARY.map((g, i) => {
          const date = dates.get(g.id);
          const badge = posted.has(g.id)
            ? { label: 'Onaylandı', tone: 'success' as const }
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
                borderBottomWidth: i === GLOSSARY.length - 1 ? 0 : StyleSheet.hairlineWidth,
                borderBottomColor: t.colors.border,
              })}
            >
              <AppText variant="label" color="textSecondary" style={{ width: 26 }}>
                {i + 1}
              </AppText>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong">{g.term}</AppText>
              </View>
              {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
              <Icon name="chevronRight" size={16} color={t.colors.textTertiary} strokeWidth={2} />
            </Pressable>
          );
        })}
      </Card>
    </Screen>
  );
}
