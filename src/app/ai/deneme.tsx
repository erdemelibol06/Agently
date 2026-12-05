import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen } from '@/components';
import { AttemptList, chainFailureText } from '@/features/ai/AttemptList';
import { sampleDay, sampleImage, sampleText } from '@/features/ai/samples';
import { saveToGallery } from '@/features/gallery/galleryService';
import { PromptBox } from '@/features/gallery/PromptBox';
import { checkRelevance } from '@/features/ai/vision';
import type { Attempt } from '@/lib/ai/chain';
import { findBannedPhrases, type DayContext } from '@/lib/ai/prompts';
import { deleteMedia, mediaUri } from '@/lib/media';
import { useTheme } from '@/theme';

type Outcome<T> = { ok: true; value: T; provider: string; attempts: Attempt[] } | { ok: false; message: string; attempts: Attempt[] };

export default function TrialScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [day, setDay] = useState<DayContext | null>(null);
  const [textBusy, setTextBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [text, setText] = useState<Outcome<string> | null>(null);
  const [image, setImage] = useState<Outcome<{ fileName: string; source?: string }> | null>(null);
  const [check, setCheck] = useState<string | null>(null);
  const [usedPrompt, setUsedPrompt] = useState<string | null>(null);

  // Deneme görselleri kalıcı değildir: ekrandan çıkınca ya da yenisi gelince silinir.
  const tempFiles = useRef<string[]>([]);
  useEffect(() => {
    sampleDay(db).then(setDay);
    return () => tempFiles.current.forEach(deleteMedia);
  }, [db]);

  const runText = async () => {
    if (!day) return;
    setTextBusy(true);
    try {
      const r = await sampleText(db, day);
      setText(r.ok ? { ok: true, value: r.value.text, provider: r.used.providerName, attempts: r.attempts } : { ok: false, message: chainFailureText(r.reason), attempts: r.attempts });
    } catch (e) {
      setText({ ok: false, message: e instanceof Error ? e.message : String(e), attempts: [] });
    } finally {
      setTextBusy(false);
    }
  };

  const runImage = async () => {
    if (!day) return;
    setImageBusy(true);
    setCheck(null);
    setUsedPrompt(null);
    try {
      const r = await sampleImage(db, day);
      if (r.ok) {
        const at = r.value.attribution;
        const source = at ? (at.author ? `${at.sourceName} · ${at.author}` : at.sourceName) : undefined;
        tempFiles.current.forEach(deleteMedia);
        tempFiles.current = [r.value.fileName];
        setImage({ ok: true, value: { fileName: r.value.fileName, source }, provider: r.used.providerName, attempts: r.attempts });
        // Havuz'daki gibi görsel denetimi: sonuç burada gösterilir (deneme görseli elenmez).
        const stock = r.used.providerId === 'pexels' || r.used.providerId === 'pixabay';
        setUsedPrompt(stock ? `Stok araması: ${r.brief.stockQuery}` : r.brief.imagePrompt);
        setCheck('Konuya uygunluğu denetleniyor…');
        const v = await checkRelevance(db, r.value.fileName, { name: day.name, description: day.description, category: day.category, solemn: day.solemn, scene: r.brief.scene ?? day.visual?.scene });
        // Deneme görseli de kota/ücret harcar: Galeri'ye kaydedilir, sonra kullanılabilir.
        await saveToGallery(db, {
          fileName: r.value.fileName,
          origin: 'generated',
          topic: day.name,
          providerName: r.used.providerName,
          author: at?.author ?? null,
          sourceUrl: at?.sourceUrl ?? null,
          prompt: stock ? `Stok araması: ${r.brief.stockQuery}` : r.brief.imagePrompt,
          note: v.status === 'rejected' ? v.verdict.reason || 'Konuya uymadı' : null,
        });
        setCheck(
          v.status === 'unavailable'
            ? `Denetim yapılamadı: ${v.message}`
            : `${v.status === 'accepted' ? '✓ Havuz\'a alınırdı' : '✕ Havuz\'a alınmazdı'} · Puan ${v.verdict.score}/10${v.verdict.reason ? ` · ${v.verdict.reason}` : ''} (${v.checker})`,
        );
      } else setImage({ ok: false, message: chainFailureText(r.reason), attempts: r.attempts });
    } catch (e) {
      setImage({ ok: false, message: e instanceof Error ? e.message : String(e), attempts: [] });
    } finally {
      setImageBusy(false);
    }
  };

  const banned = text?.ok ? findBannedPhrases(text.value) : [];

  return (
    <Screen title="Deneme" subtitle="Sıradaki hizmetlerle örnek üretir. Görseller Galeri'ye de kaydedilir." hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: 2 }}>
          <AppText variant="overline" color="textSecondary">
            Örnek konu
          </AppText>
          <AppText variant="bodyStrong">{day?.name ?? 'Yükleniyor…'}</AppText>
          {day ? (
            <AppText variant="caption" color="textSecondary">
              {day.dateText}
            </AppText>
          ) : null}
        </Card>

        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          <Button title="Örnek metin" flex icon="sparkle" disabled={!day} loading={textBusy} onPress={runText} />
          <Button title="Örnek görsel" flex variant="secondary" icon="image" disabled={!day} loading={imageBusy} onPress={runImage} />
        </View>
        <AppText variant="caption" color="textSecondary">
          Her deneme günlük haklardan kullanır. Görsel denemesi önce metin hizmetinden kısa bir görsel tarifi ister.
        </AppText>

        {text ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">Metin</AppText>
            {text.ok ? (
              <>
                <AppText variant="callout">{text.value}</AppText>
                {banned.length > 0 ? (
                  <AppText variant="caption" color="danger">
                    Yasaklı ifade bulundu: {banned.join(', ')}. Paylaşım öncesi bu metin düzeltilmeden onaya gönderilmeyecek.
                  </AppText>
                ) : null}
                <AppText variant="caption" color="textSecondary">
                  Hazırlayan: {text.provider}
                </AppText>
              </>
            ) : (
              <AppText variant="callout" color="danger">
                {text.message}
              </AppText>
            )}
            <AttemptList attempts={text.attempts} />
          </Card>
        ) : null}

        {image ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">Görsel</AppText>
            {image.ok ? (
              <>
                <Image
                  source={{ uri: mediaUri(image.value.fileName) }}
                  style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}
                  contentFit="cover"
                />
                <AppText variant="caption" color="textSecondary">
                  Hazırlayan: {image.provider}
                  {image.value.source ? ` · Kaynak: ${image.value.source}` : ''}
                </AppText>
                {check ? (
                  <AppText variant="caption" color={check.startsWith('✓') ? 'success' : check.startsWith('✕') ? 'danger' : 'textSecondary'}>
                    Görsel denetimi: {check}
                  </AppText>
                ) : null}
                {usedPrompt ? <PromptBox prompt={usedPrompt} /> : null}
              </>
            ) : (
              <AppText variant="callout" color="danger">
                {image.message}
              </AppText>
            )}
            <AttemptList attempts={image.attempts} />
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
