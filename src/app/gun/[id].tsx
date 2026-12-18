import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, IconButton, Screen, SwitchRow, TextField, NotFound } from '@/components';
import { deleteCustomDay, setDayEnabled } from '@/db/calendarRepository';
import { findOccurrence } from '@/features/calendar/occurrences';
import { ProduceCard } from '@/features/pool/ProduceCard';
import { BUILTIN_DAYS, CATEGORY_LABELS, customIdNumber, saveDayScenes } from '@/features/calendar/definitions';
import { useCalendarData } from '@/features/calendar/useCalendarData';
import { MAX_DAY_SCENES, sameScenes, sceneProblems, scenesOf } from '@/lib/calendar/dayScenes';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatLong, formatRange, relativeLabel, todayIso } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

export default function DayDetailScreen() {
  const { id, start, end, estimated: estimatedParam } = useLocalSearchParams<{ id: string; start?: string; end?: string; estimated?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { data, reload } = useCalendarData();
  const [scenes, setScenes] = useState<string[] | null>(null);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [savingScenes, setSavingScenes] = useState(false);
  const loadedDef = data?.definitions.find((d) => d.id === id);

  // Ekran açıldığında günün şu an kullanılan sahneleri (kullanıcınınki varsa onlar) forma gelir.
  useEffect(() => {
    if (loadedDef && scenes === null) setScenes(scenesOf(loadedDef));
  }, [loadedDef, scenes]);

  if (!data) return null;
  const def = data.definitions.find((d) => d.id === id);
  if (!def) return <NotFound message="Bu gün bulunamadı. Silinmiş olabilir." />;

  const enabled = !data.disabled.has(def.id);
  const customId = customIdNumber(def.id);
  const today = todayIso();
  const hasDate = typeof start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(start);
  const endDate = typeof end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : start;
  const estimated = estimatedParam === '1';

  const toggle = async (v: boolean) => {
    await setDayEnabled(db, def.id, v);
    reload();
  };

  const builtin = BUILTIN_DAYS.find((d) => d.id === def.id);
  const builtinScenes = builtin ? scenesOf(builtin) : [];
  const hasOwnScenes = Boolean(data.scenes[def.id]);
  const list = scenes ?? [];
  const current = scenesOf(def);
  const dirty = !sameScenes(list, current);

  const setScene = (index: number, text: string) => setScenes(list.map((s, i) => (i === index ? text : s)));
  const addScene = () => setScenes([...list, '']);
  const removeScene = (index: number) => setScenes(list.filter((_, i) => i !== index));

  const saveScenes = async () => {
    const problems = sceneProblems(list);
    const banned = findBannedPhrases(list.join(' '));
    const err = problems[0] ?? (banned.length > 0 ? `Sahnede kullanılmaması gereken ifade var: ${banned.join(', ')}` : null);
    setSceneError(err);
    if (err) return;
    setSavingScenes(true);
    try {
      // Hazır sahnelerle aynıysa kayıt tutulmaz; böylece uygulama güncellemelerindeki yeni sahneler de gelir.
      await saveDayScenes(db, def.id, builtin && sameScenes(list, builtinScenes) ? [] : list);
      await reload();
      setScenes(null);
    } finally {
      setSavingScenes(false);
    }
  };

  const resetScenes = () => {
    Alert.alert('Hazır sahnelere dönülsün mü?', 'Yazdığınız sahneler silinir, bu gün için uygulamanın hazır sahneleri kullanılır.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Hazır sahnelere dön',
        onPress: async () => {
          await saveDayScenes(db, def.id, []);
          setSceneError(null);
          await reload();
          setScenes(null);
        },
      },
    ]);
  };

  const remove = () => {
    if (customId === null) return;
    Alert.alert(`"${def.name}" silinsin mi?`, undefined, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await deleteCustomDay(db, customId);
          await saveDayScenes(db, def.id, []);
          goBack();
        },
      },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader>
        <View style={{ gap: t.spacing.xl }}>
          <View style={{ gap: t.spacing.sm }}>
            <Badge label={CATEGORY_LABELS[def.category] ?? def.category} tone={def.tone === 'solemn' ? 'neutral' : 'info'} />
            <AppText variant="title" accessibilityRole="header">
              {def.name}
            </AppText>
            {hasDate ? (
              <AppText color="textSecondary">
                {start === endDate ? formatLong(start!) : formatRange(start!, endDate!)} · {relativeLabel({ start: start!, end: endDate! }, today)}
              </AppText>
            ) : null}
          </View>

          {def.description ? (
            <Card>
              <AppText>{def.description}</AppText>
            </Card>
          ) : null}

          {estimated ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.warningSoft }}>
              <Icon name="info" size={20} color={t.colors.warning} strokeWidth={2} />
              <AppText variant="caption" color="warning" style={{ flex: 1 }}>
                Bu tarih tahminidir. Resmî duyuru yapıldığında gün listesi güncellenecek; paylaşımdan önce kontrol edin.
              </AppText>
            </View>
          ) : null}

          {def.tone === 'solemn' ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
              <Icon name="info" size={20} color={t.colors.textSecondary} strokeWidth={2} />
              <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                Anma günü: Bu günün içerikleri ağırbaşlı bir dille hazırlanır, tanıtım ya da satış ifadesi içermez.
              </AppText>
            </View>
          ) : null}

          <Card padded={false}>
            <SwitchRow
              title="Bu gün için paylaşım hazırla"
              subtitle={enabled ? 'Açık · listede ve üretimde yer alır' : 'Kapalı · listede görünmez'}
              value={enabled}
              onValueChange={toggle}
              last
            />
          </Card>

          <Card style={{ gap: t.spacing.md }}>
            <View style={{ gap: t.spacing.xs }}>
              <AppText variant="heading">Görsel sahneleri</AppText>
              <AppText variant="caption" color="textSecondary">
                Yapay zekâ görseli bu sahnelerden biriyle çizer; her alternatif farklı bir sahne kullanır. İlk sahne ana sahnedir. Sahneyi İngilizce yazarsanız sonuç daha isabetli olur. İnsanları arkadan ya da uzaktan anlatın; müşteri bilgisi yazmayın.
              </AppText>
            </View>
            {list.length === 0 ? (
              <AppText variant="caption" color="textSecondary">
                Bu gün için sahne yok; görsel, gün adına ve açıklamasına göre hazırlanır.
              </AppText>
            ) : null}
            {list.map((scene, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <TextField
                    label={i === 0 ? '1. sahne (ana sahne)' : `${i + 1}. sahne`}
                    multiline
                    value={scene}
                    onChangeText={(text) => setScene(i, text)}
                    placeholder="ör. a family seen from behind watching fireworks over a city skyline at night"
                  />
                </View>
                <View style={{ paddingTop: 26 }}>
                  <IconButton icon="close" label={`${i + 1}. sahneyi sil`} size={36} onPress={() => removeScene(i)} />
                </View>
              </View>
            ))}
            {list.length < MAX_DAY_SCENES ? <Button title="Sahne ekle" icon="plus" size="small" variant="ghost" onPress={addScene} /> : null}
            {sceneError ? (
              <AppText variant="caption" color="danger">
                {sceneError}
              </AppText>
            ) : null}
            {dirty ? <Button title="Sahneleri kaydet" onPress={saveScenes} loading={savingScenes} /> : null}
            {builtin && hasOwnScenes ? <Button title="Hazır sahnelere dön" variant="secondary" size="small" onPress={resetScenes} /> : null}
          </Card>

          {enabled && hasDate ? (
            <ProduceCard
              resolve={async () => {
                if (dirty) {
                  Alert.alert('Sahneler kaydedilmedi', 'Görseller kayıtlı sahnelerle çizilir. Önce "Sahneleri kaydet"e dokunun.');
                  return null;
                }
                const o = await findOccurrence(db, def.id, start!);
                if (!o) Alert.alert('Gün bulunamadı', 'Bu günün tarihi değişmiş olabilir. Önemli günler listesinden yeniden açın.');
                return o;
              }}
              note={estimated ? 'Bu tarih tahminidir; paylaşımdan önce kontrol edin.' : undefined}
            />
          ) : (
            <AppText variant="caption" color="textSecondary">
              {!enabled ? 'Görsel, animasyon ya da video üretmek için önce "Bu gün için paylaşım hazırla"yı açın.' : 'Bu günün tarihi henüz belli değil; tarih belli olunca buradan üretebilirsiniz.'}
            </AppText>
          )}

          {customId !== null ? <Button title="Bu özel günü sil" variant="danger" icon="trash" onPress={remove} /> : null}
        </View>
      </Screen>
    </>
  );
}
