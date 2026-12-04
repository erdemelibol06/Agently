import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, SegmentedControl, TextField } from '@/components';
import { getProfile } from '@/db/repositories';
import { loadHashtagPrefs, saveHashtagPrefs } from '@/features/content/contentService';
import { buildHashtags, parseTagList } from '@/lib/hashtags';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

const MAX_OPTIONS = [
  { value: 8, label: '8' },
  { value: 12, label: '12' },
  { value: 15, label: '15' },
];

export function HashtagSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [ready, setReady] = useState(false);
  const [fixed, setFixed] = useState('');
  const [local, setLocal] = useState('');
  const [max, setMax] = useState(12);
  const [agency, setAgency] = useState('');

  useEffect(() => {
    (async () => {
      const [p, profile] = await Promise.all([loadHashtagPrefs(db), getProfile(db).catch(() => null)]);
      setFixed(p.fixed.join(' '));
      setLocal(p.local.join(' '));
      setMax(p.max);
      setAgency(profile?.title ?? '');
      setReady(true);
    })();
  }, [db]);

  const preview = useMemo(
    () =>
      buildHashtags({
        dayName: 'Deprem Haftası',
        category: 'sigorta',
        description: 'Depreme hazırlık haftası; zorunlu deprem sigortası (DASK) ve konut sigortası konusu.',
        dayTags: ['DepremHaftası', 'DepremeHazırlık'],
        agencyName: agency || undefined,
        prefs: { fixed: parseTagList(fixed), local: parseTagList(local), max },
      }),
    [fixed, local, max, agency],
  );

  if (!ready) return null;

  return (
    <SectionScaffold
      chrome={chrome}
      title="Hashtagler"
      subtitle="Her paylaşıma güne özel ve konuya uygun etiketler otomatik eklenir. Buradakiler de her paylaşıma eklenir."
      onSubmit={async () => {
        await saveHashtagPrefs(db, { fixed: parseTagList(fixed), local: parseTagList(local), max });
        return true;
      }}
    >
      <TextField
        label="Sabit etiketler"
        value={fixed}
        onChangeText={setFixed}
        placeholder="ör. SigortaAcentesi"
        autoCapitalize="none"
        autoCorrect={false}
        hint="Acente adınız zaten eklenir. Boşluk ya da virgülle ayırın."
      />
      <TextField
        label="Yerel etiketler"
        value={local}
        onChangeText={setLocal}
        placeholder="ör. Ankara, Sincan, Etimesgut"
        autoCapitalize="words"
        autoCorrect={false}
        hint="Şehir, ilçe ya da semt. Bölgedeki takipçilere ulaşmayı kolaylaştırır."
      />
      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="label">En fazla etiket sayısı</AppText>
        <SegmentedControl options={MAX_OPTIONS} value={max} onChange={setMax} accessibilityLabel="En fazla etiket sayısı" />
      </View>
      <Card style={{ gap: t.spacing.sm }}>
        <AppText variant="overline" color="textSecondary">
          Örnek: Deprem Haftası
        </AppText>
        <AppText variant="callout" color="primary">
          {preview.join(' ')}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          Anma, milli ve dini günlerde sigorta ürünü etiketleri (Kasko, DASK…) kullanılmaz.
        </AppText>
      </Card>
    </SectionScaffold>
  );
}
