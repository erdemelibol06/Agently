import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, SegmentedControl, TextField } from '@/components';
import { findOccurrence, loadOccurrences } from '@/features/calendar/occurrences';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { addVideoToDay, createTopicDay, writeVideoScript } from '@/features/video/videoService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatRange, todayIso, type Occurrence } from '@/lib/calendar/engine';
import { makeVideoThumb, pickVideo } from '@/lib/media';
import { scriptAsText, type VideoScript } from '@/lib/video';
import { useTheme } from '@/theme';

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Mode = 'takvim' | 'konu';

/**
 * Konuya göre video: senaryo ve sahne istemleri hazırlanır, video seçtiğiniz araçta üretilir,
 * "Güne ekle" ile video, metin ve hashtaglerle birlikte Havuz'a gider.
 */
export default function VideoScreen() {
  const params = useLocalSearchParams<{ id?: string; start?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [mode, setMode] = useState<Mode>('takvim');
  const [days, setDays] = useState<Occurrence[]>([]);
  const [occ, setOcc] = useState<Occurrence | null>(null);
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date());
  const [script, setScript] = useState<VideoScript | null>(null);
  const [scriptBy, setScriptBy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        setDays(await loadOccurrences(db, todayIso(), 30));
        if (params.id && params.start) setOcc(await findOccurrence(db, params.id, params.start));
      })();
    }, [db, params.id, params.start]),
  );

  const choose = (o: Occurrence) => {
    setOcc(o);
    setScript(null);
  };

  const write = async () => {
    let target = occ;
    if (mode === 'konu') {
      if (!topic.trim()) {
        Alert.alert('Konu yazın', 'Videonun konusunu yazın (ör. “Kışın araç bakımı”).');
        return;
      }
      if (findBannedPhrases(`${topic} ${note}`).length) {
        Alert.alert('İfadeyi değiştirin', `Şu ifadeler kullanılmamalı: ${findBannedPhrases(`${topic} ${note}`).join(', ')}.`);
        return;
      }
    }
    setBusy(true);
    setNotice(null);
    try {
      // Aynı konu için ikinci kez gün açılmaz.
      if (mode === 'konu' && !(target && target.name === topic.trim())) {
        target = await createTopicDay(db, topic, toIso(date), note);
        setOcc(target);
      }
      if (!target) throw new Error('Konu takvime eklenemedi. Yeniden deneyin.');
      const r = await writeVideoScript(db, target);
      setScript(r.script);
      setScriptBy(r.providerName);
      setNotice(r.notice);
    } catch (e) {
      Alert.alert('Senaryo yazılamadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (key: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  const addVideo = async () => {
    if (!occ) return;
    setAdding(true);
    try {
      const res = await pickVideo('vid');
      if (res.status === 'denied') {
        Alert.alert('İzin gerekli', 'Video eklemek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
        return;
      }
      if (res.status !== 'ok') return;
      const key = await addVideoToDay(db, occ, res.fileName, await makeVideoThumb(res.fileName), occ.category === 'ozel' && mode === 'konu');
      engine.touch();
      router.push({ pathname: '/havuz/[key]', params: { key } });
    } finally {
      setAdding(false);
    }
  };

  const visibleDays = showAll ? days : days.slice(0, 8);

  return (
    <Screen title="Video hazırla" subtitle="Konuya göre Reels senaryosu, sahne istemleri ve Havuz'a ekleme" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">1. Konuyu seçin</AppText>
          <SegmentedControl
            options={[
              { value: 'takvim', label: 'Takvimden' },
              { value: 'konu', label: 'Kendi konum' },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setScript(null);
              if (m === 'konu') setOcc(null);
            }}
            accessibilityLabel="Konu kaynağı"
          />
          {mode === 'takvim' ? (
            <View style={{ gap: t.spacing.xs }}>
              {visibleDays.map((o) => {
                const on = occ?.dayId === o.dayId && occ?.start === o.start;
                return (
                  <Pressable
                    key={`${o.dayId}@${o.start}`}
                    onPress={() => choose(o)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={{
                      padding: t.spacing.md,
                      borderRadius: t.radius.md,
                      borderWidth: 1,
                      borderColor: on ? t.colors.primary : t.colors.border,
                      backgroundColor: on ? t.colors.infoSoft : 'transparent',
                    }}
                  >
                    <AppText variant="bodyStrong" color={on ? 'primary' : 'text'} numberOfLines={1}>
                      {o.name}
                    </AppText>
                    <AppText variant="caption" color="textSecondary">
                      {formatRange(o.start, o.end)}
                    </AppText>
                  </Pressable>
                );
              })}
              {days.length > 8 ? <Button title={showAll ? 'Daha az göster' : `Tümü (${days.length})`} variant="ghost" size="small" onPress={() => setShowAll((v) => !v)} /> : null}
            </View>
          ) : (
            <View style={{ gap: t.spacing.md }}>
              <TextField label="Konu" value={topic} onChangeText={setTopic} placeholder="ör. Kışın araç bakımı ve kasko" />
              <TextField label="Ayrıntı (isteğe bağlı)" value={note} onChangeText={setNote} multiline placeholder="Videoda vurgulanmasını istediğiniz noktalar" />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <AppText variant="label">Paylaşım günü</AppText>
                <DateTimePicker
                  value={date}
                  mode="date"
                  display="compact"
                  locale="tr-TR"
                  minimumDate={new Date()}
                  accentColor={t.colors.primary}
                  themeVariant={t.scheme}
                  onChange={(_, d) => d && setDate(d)}
                />
              </View>
            </View>
          )}
          <Button title={script ? 'Senaryoyu yeniden yaz' : 'Senaryo yaz'} icon="sparkle" loading={busy} disabled={mode === 'takvim' && !occ} onPress={write} />
        </Card>

        {busy && !script ? <ActivityIndicator color={t.colors.textSecondary} /> : null}

        {script ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">2. Videoyu üretin</AppText>
            <AppText variant="caption" color="textSecondary">
              Sahne istemlerini kullandığınız video aracına (CapCut, Canva, Meta AI vb.) yapıştırın; ekran yazılarını videonun üzerine ekleyin. Çıkan videoyu telefonunuza kaydedin.
              {scriptBy ? ` Senaryo yapay zekâ ile yazıldı: ${scriptBy}.` : ''}
            </AppText>
            {!scriptBy ? (
              <View style={{ padding: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.warningSoft, gap: t.spacing.xs }}>
                <AppText variant="bodyStrong" color="warning">
                  Yapay zekâ senaryo yazamadı; hazır kalıp gösteriliyor.
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {notice ? `${notice} ` : ''}Ayarlar {'>'} Yapay zekâ bölümünden metin hizmetlerini kontrol edip "Senaryoyu yeniden yaz"a basın.
                </AppText>
              </View>
            ) : null}
            <View style={{ gap: 4 }}>
              <AppText variant="label">Açılış yazısı</AppText>
              <AppText variant="callout">{script.hook}</AppText>
            </View>
            {script.shots.map((s, i) => (
              <View key={i} style={{ gap: t.spacing.xs, paddingTop: t.spacing.sm, borderTopWidth: 1, borderTopColor: t.colors.border }}>
                <AppText variant="label">Sahne {i + 1}</AppText>
                <AppText variant="callout">Ekran yazısı: {s.text}</AppText>
                <AppText variant="caption" color="textSecondary" numberOfLines={4}>
                  {s.prompt}
                </AppText>
                <Button
                  title={copied === `s${i}` ? 'Kopyalandı' : 'İstemi kopyala'}
                  icon={copied === `s${i}` ? 'check' : undefined}
                  variant="secondary"
                  size="small"
                  onPress={() => copy(`s${i}`, s.prompt)}
                  style={{ alignSelf: 'flex-start' }}
                />
              </View>
            ))}
            <View style={{ gap: 4, paddingTop: t.spacing.sm, borderTopWidth: 1, borderTopColor: t.colors.border }}>
              <AppText variant="label">Kapanış yazısı</AppText>
              <AppText variant="callout">{script.cta}</AppText>
            </View>
            <Button title={copied === 'all' ? 'Kopyalandı' : 'Tüm senaryoyu kopyala'} icon={copied === 'all' ? 'check' : undefined} variant="secondary" onPress={() => copy('all', scriptAsText(script))} />
          </Card>
        ) : null}

        {occ ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">{script ? '3. ' : ''}Güne ekle</AppText>
            <AppText variant="caption" color="textSecondary">
              Hazır videonuzu seçin: {occ.name} ({formatRange(occ.start, occ.end)}) için paylaşım metni ve hashtagler hazırlanır, video Havuz'da onayınızı bekler.
            </AppText>
            <Button title="Videoyu seç ve güne ekle" icon="play" loading={adding} onPress={addVideo} />
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
