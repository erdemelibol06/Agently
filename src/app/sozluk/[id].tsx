import React, { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, NotFound } from '@/components';
import { deleteUserTerm, findTermEntry, loadTerms, setTermHidden } from '@/features/calendar/occurrences';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { formatLong } from '@/lib/calendar/engine';
import type { TermEntry } from '@/lib/glossary';
import { useTheme } from '@/theme';

export default function GlossaryTermScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [entry, setEntry] = useState<TermEntry | undefined>(() => findTermEntry(id ?? ''));

  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    await loadTerms(db);
    setEntry(findTermEntry(id ?? ''));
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
            if (entry.origin === 'custom') router.back();
            else load();
          },
        },
      ],
    );

  const subtitle = entry.hidden ? 'Seriden çıkarıldı' : start ? `Paylaşım: ${formatLong(start)}` : 'Henüz tarihi yok';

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
