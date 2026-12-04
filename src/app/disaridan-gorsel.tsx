import React, { useEffect, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen } from '@/components';
import { getCustomDays } from '@/db/calendarRepository';
import { addPoolItem, ensurePoolDay } from '@/db/poolRepository';
import { getProfile } from '@/db/repositories';
import { dayContextOf, prepareImageBrief } from '@/features/ai/samples';
import { allDefinitions } from '@/features/calendar/definitions';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { addDays, formatRange, upcomingOccurrences, type Occurrence } from '@/lib/calendar/engine';
import { pickExternalImage } from '@/lib/media';
import { useTheme } from '@/theme';

const APPS = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
  { name: 'Copilot', url: 'https://copilot.microsoft.com/' },
];

/** Hazır istemi verir; dışarıda üretilen görseli galeriden seçip havuza ekler. */
export default function ExternalImageScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [occ, setOcc] = useState<Occurrence | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    (async () => {
      const custom = await getCustomDays(db);
      const list = upcomingOccurrences(allDefinitions(custom), { from: addDays(start, -1), days: 3 });
      const o = list.find((x) => x.dayId === id && x.start === start) ?? null;
      setOcc(o);
      if (!o) return;
      const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
      const brief = await prepareImageBrief(db, dayContextOf(o, agencyName), 0);
      setPrompt(
        `Create a vertical 4:5 (1080x1350 px) image for an Instagram post. ${brief.imagePrompt} ` +
          'Absolutely no text, letters, numbers, logos or watermarks. Leave calm empty space at the top for a headline. No recognizable real people.',
      );
    })();
  }, [db, id, start]);

  const copy = async () => {
    if (!prompt) return;
    await Clipboard.setStringAsync(prompt);
    setCopied(true);
  };

  const pick = async () => {
    if (!occ) return;
    setAdding(true);
    try {
      const res = await pickExternalImage();
      if (res.status === 'denied') {
        Alert.alert('İzin gerekli', 'Görsel eklemek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
        return;
      }
      if (res.status !== 'ok') return;
      await ensurePoolDay(db, occ.dayId, occ.start, occ.end);
      await addPoolItem(db, {
        dayId: occ.dayId,
        occStart: occ.start,
        fileName: res.fileNames[0],
        source: 'external',
        providerId: null,
        providerName: null,
        style: null,
        author: null,
        sourceUrl: null,
      });
      engine.touch();
      router.back();
    } finally {
      setAdding(false);
    }
  };

  return (
    <Screen title="Dışarıdan görsel ekle" subtitle={occ ? `${occ.name} · ${formatRange(occ.start, occ.end)}` : undefined} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">1. İstemi kopyalayın</AppText>
          <AppText variant="caption" color="textSecondary">
            Bu metin görselin konuyla uyumlu olması için hazırlandı. Logo, telefon ve yazılar 5. adımda şablonla eklenecek; görselde yazı istemeyin.
          </AppText>
          <View style={{ backgroundColor: t.colors.surfaceMuted, borderRadius: t.radius.md, padding: t.spacing.md }}>
            <AppText variant="caption" selectable>
              {prompt ?? 'Hazırlanıyor…'}
            </AppText>
          </View>
          <Button title={copied ? 'Kopyalandı' : 'İstemi kopyala'} icon={copied ? 'check' : undefined} disabled={!prompt} onPress={copy} />
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">2. Görseli üretin</AppText>
          <AppText variant="caption" color="textSecondary">
            Uygulamalardan birini açın, istemi yapıştırın ve üretilen görseli Fotoğraflar'a kaydedin.
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
            {APPS.map((a) => (
              <Button key={a.name} title={a.name} variant="secondary" size="small" flex onPress={() => Linking.openURL(a.url)} />
            ))}
          </View>
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">3. Galeriden seçin</AppText>
          <AppText variant="caption" color="textSecondary">
            Seçtiğiniz görsel 4:5 olarak kırpılıp bu günün alternatiflerine eklenir.
          </AppText>
          <Button title="Galeriden seç" icon="image" disabled={!occ} loading={adding} onPress={pick} />
        </Card>
      </View>
    </Screen>
  );
}
