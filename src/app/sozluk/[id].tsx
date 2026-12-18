import React, { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, NotFound } from '@/components';
import { deleteUserTerm, findTermEntry, getGlossaryAssignments, glossaryOccurrence, loadTerms, moveTermTo, planTermForward, setTermHidden } from '@/features/calendar/occurrences';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { ProduceCard } from '@/features/pool/ProduceCard';
import { formatLong, todayIso, type IsoDate } from '@/lib/calendar/engine';
import { PRODUCTION_DAYS } from '@/lib/pool/plan';
import type { TermEntry } from '@/lib/glossary';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

export default function GlossaryTermScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [entry, setEntry] = useState<TermEntry | undefined>(() => findTermEntry(id ?? ''));

  const [loaded, setLoaded] = useState(false);
  /** Terimin bugünden sonraki seri tarihi (varsa). */
  const [date, setDate] = useState<IsoDate | null>(start || null);
  const load = useCallback(async () => {
    await loadTerms(db);
    setEntry(findTermEntry(id ?? ''));
    const today = todayIso();
    const dates = [...(await getGlossaryAssignments(db))].filter(([d, tid]) => tid === id && d >= today).map(([d]) => d).sort();
    setDate(dates[0] ?? null);
    setLoaded(true);
  }, [db, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!entry) return loaded ? <NotFound message="Bu terim bulunamadı. Silinmiş olabilir." /> : null;
  const term = entry.term;

  const toggle = async () => {
    await setTermHidden(db, term.id, !entry.hidden);
    engine.touch();
    load();
  };

  const remove = () =>
    Alert.alert(
      entry.origin === 'custom' ? 'Terimi sil' : 'Hazır hâline döndür',
      entry.origin === 'custom' ? `“${term.term}” silinsin mi?` : 'Yaptığınız değişiklikler silinir, terim uygulamayla gelen açıklamaya döner.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: entry.origin === 'custom' ? 'Sil' : 'Döndür',
          style: 'destructive',
          onPress: async () => {
            await deleteUserTerm(db, term.id);
            engine.touch();
            if (entry.origin === 'custom') goBack();
            else load();
          },
        },
      ],
    );

  const subtitle = entry.hidden ? 'Seriden çıkarıldı' : date ? `Paylaşım: ${formatLong(date)}` : 'Henüz tarihi yok';

  /** Üretim için terimin yakın bir tarihi olmalı (Havuz önümüzdeki günleri üretir); yoksa onayla öne alınır. */
  const ensureDate = async (): Promise<IsoDate | null> => {
    if (date) return date;
    const plan = await planTermForward(db, term.id, PRODUCTION_DAYS);
    if (!plan) {
      Alert.alert('Tarih bulunamadı', 'Sigorta Sözlüğü serisi kapalı ya da önümüzdeki günlerdeki tüm sözlük tarihlerinin görseli hazır. Serinin gününü İçerik > Sigorta Sözlüğü ekranından değiştirebilirsiniz.');
      return null;
    }
    if (plan.date === date) return date;
    const ok = await new Promise<boolean>((resolve) =>
      Alert.alert(
        'Terim öne alınsın mı?',
        `“${term.term}” ${formatLong(plan.date)} tarihindeki sözlük paylaşımına alınır.${plan.replaced ? ` O günün terimi (“${plan.replaced.term}”) ve sonrakiler sırasını koruyarak birer tarih kayar.` : ''}`,
        [
          { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Öne al', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    );
    if (!ok) return null;
    await moveTermTo(db, term.id, plan.date);
    setDate(plan.date);
    engine.touch();
    return plan.date;
  };

  return (
    <Screen eyebrow="Sigorta Sözlüğü" title={`${term.term} nedir?`} subtitle={subtitle} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="body">{term.explanation}</AppText>
          <AppText variant="caption" color="textSecondary">
            Kaynak: {term.source}
            {entry.origin !== 'builtin' ? ` · ${entry.origin === 'custom' ? 'sizin eklediğiniz terim' : 'sizin düzenlemeniz'}` : ''}
          </AppText>
        </Card>
        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          <Button title="Düzenle" icon="palette" variant="secondary" flex onPress={() => router.push({ pathname: '/sozluk/duzenle', params: { id: term.id } })} />
          <Button title={entry.hidden ? 'Seriye geri al' : 'Seriden çıkar'} icon={entry.hidden ? 'plus' : 'close'} variant="secondary" flex onPress={toggle} />
        </View>
        {!entry.hidden ? (
          <ProduceCard
            resolve={async () => {
              const d = await ensureDate();
              return d ? glossaryOccurrence(term, d) : null;
            }}
            note={date ? undefined : 'Terimin henüz tarihi yoksa önce serideki ilk uygun tarihe alınır (size sorulur).'}
          />
        ) : null}
        {entry.origin !== 'builtin' ? (
          <Button title={entry.origin === 'custom' ? 'Terimi sil' : 'Hazır hâline döndür'} icon={entry.origin === 'custom' ? 'trash' : 'refresh'} variant="ghost" onPress={remove} />
        ) : null}
        <AppText variant="caption" color="textSecondary">
          Görseli, paylaşım gününden önce diğer içeriklerle birlikte üretilir ve Havuz'da onayınızı bekler. Seriden çıkarılan terimin henüz görseli hazırlanmamış günü takvimden kalkar; seri sıradaki terimle devam eder.
        </AppText>
      </View>
    </Screen>
  );
}
