import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, SegmentedControl, TextField } from '@/components';
import { getProfile } from '@/db/repositories';
import { loadHashtagPrefs, saveHashtagPrefs } from '@/features/content/contentService';
import { buildHashtags, parseTagList, suggestLocalTags } from '@/lib/hashtags';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

const MAX_OPTIONS = [
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
];

export function HashtagSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [ready, setReady] = useState(false);
  const [fixed, setFixed] = useState('');
  const [local, setLocal] = useState('');
  const [max, setMax] = useState(5);
  const [agency, setAgency] = useState('');
  const [fromAddress, setFromAddress] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      const [p, profile] = await Promise.all([loadHashtagPrefs(db), getProfile(db).catch(() => null)]);
      setFromAddress(suggestLocalTags([profile?.address ?? '']));
      setFixed(p.fixed.join(' '));
      setLocal(p.local.join(' '));
      setMax(MAX_OPTIONS.some((o) => o.value === p.max) ? p.max : 5);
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
        addressLocal: fromAddress,
      }),
    [fixed, local, max, agency, fromAddress],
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
        hint="Acente adınız zaten eklenir. Toplam 5 etiket sınırına dahildir; az tutun."
      />
      <TextField
        label="Yerel etiketler"
        value={local}
        onChangeText={setLocal}
        placeholder="ör. Ankara, Sincan, Etimesgut"
        autoCapitalize="words"
        autoCorrect={false}
        hint={
          fromAddress.length > 0 && !local.trim()
            ? `Boş bırakırsanız adresinizden çıkarılanlar kullanılır: ${fromAddress.join(', ')}.`
            : 'Şehir, ilçe ya da semt. Her paylaşıma eklenir; bölgedeki takipçilere ulaşmayı kolaylaştırır.'
        }
      />
      {fromAddress.length > 0 && !local.trim() ? (
        <Button title="Adresten doldur" variant="secondary" size="small" onPress={() => setLocal(fromAddress.join(', '))} style={{ alignSelf: 'flex-start' }} />
      ) : null}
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
          Instagram gönderi başına en fazla 5 hashtag kabul ediyor; kalabalık olmasın diye en fazla 5 etiket kullanılır, konuyla ilgili olanlar önce gelir (güne özel, sigorta konusu, konum, acente adı). Anma, milli ve dini günlerde sigorta ürünü etiketleri (Kasko, DASK…) kullanılmaz. Gündem etiketi (hava, maç…) paylaşımdan bir gün önce 1 tane eklenebilir.
        </AppText>
      </Card>
    </SectionScaffold>
  );
}
