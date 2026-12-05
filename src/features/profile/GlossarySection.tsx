import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, SegmentedControl, SwitchRow } from '@/components';
import { loadGlossaryPrefs, loadTerms, saveGlossaryPrefs } from '@/features/calendar/occurrences';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { glossarySlots, type GlossaryPrefs } from '@/lib/glossary';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

const WEEKDAYS = [
  { value: 1, label: 'Pzt' },
  { value: 2, label: 'Sal' },
  { value: 3, label: 'Çar' },
  { value: 4, label: 'Per' },
  { value: 5, label: 'Cum' },
  { value: 6, label: 'Cmt' },
  { value: 0, label: 'Paz' },
];

const FREQ = [
  { value: 1, label: 'Her hafta' },
  { value: 2, label: 'İki haftada bir' },
];

export function GlossarySection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [prefs, setPrefs] = useState<GlossaryPrefs | null>(null);
  const [termNames, setTermNames] = useState<string[]>([]);

  useEffect(() => {
    loadGlossaryPrefs(db).then(setPrefs);
    loadTerms(db).then((list) => setTermNames(list.filter((e) => !e.hidden).map((e) => e.term.term)));
  }, [db]);

  if (!prefs) return null;
  const upcoming = glossarySlots({ ...prefs, anchor: null }, todayIso(), 30);

  return (
    <SectionScaffold
      chrome={chrome}
      title="Sigorta Sözlüğü"
      subtitle={`Poliçelerdeki terimleri sade dille anlatan bilgilendirme serisi. ${termNames.length} terim, sırayla: ${termNames.slice(0, 4).join(', ')}…`}
      onSubmit={async () => {
        await saveGlossaryPrefs(db, prefs);
        return true;
      }}
    >
      <Card padded={false}>
        <SwitchRow
          title="Seriyi takvime ekle"
          subtitle="Görselleri diğer içeriklerle birlikte üretilir, Havuz'da onayınızı bekler."
          value={prefs.enabled}
          onValueChange={(v) => setPrefs({ ...prefs, enabled: v })}
          last
        />
      </Card>

      {prefs.enabled ? (
        <>
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Paylaşım günü</AppText>
            <SegmentedControl options={WEEKDAYS} value={prefs.weekday} onChange={(v) => setPrefs({ ...prefs, weekday: v })} accessibilityLabel="Paylaşım günü" />
          </View>
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Sıklık</AppText>
            <SegmentedControl
              options={FREQ}
              value={prefs.everyWeeks}
              onChange={(v) => setPrefs({ ...prefs, everyWeeks: v === 2 ? 2 : 1 })}
              accessibilityLabel="Sıklık"
            />
          </View>
          <Card style={{ gap: t.spacing.xs }}>
            <AppText variant="overline" color="textSecondary">
              Önümüzdeki 30 gün
            </AppText>
            {upcoming.map((d) => (
              <AppText key={d} variant="callout">
                {formatLong(d)}
              </AppText>
            ))}
          </Card>
        </>
      ) : null}

      <Button title={`Terimleri yönet (${termNames.length})`} variant="secondary" onPress={() => router.push('/sozluk')} />
      <AppText variant="caption" color="textSecondary">
        Açıklamalar ilgili genel şartlardaki tanımlara dayanır ve yapay zekâya yazdırılmaz. Her terimi paylaşmadan önce Havuz'da kontrol edip onaylarsınız.
      </AppText>
    </SectionScaffold>
  );
}
