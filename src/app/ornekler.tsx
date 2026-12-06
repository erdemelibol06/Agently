import React, { useEffect, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen } from '@/components';
import { getAllPoolItems } from '@/db/poolRepository';
import { getAlbumPhotos, getAlbums, getProfile } from '@/db/repositories';
import { CATEGORY_LABELS } from '@/features/calendar/definitions';
import { findTerm, isGlossaryDay, loadOccurrences, loadTerms } from '@/features/calendar/occurrences';
import { cardSourceOf } from '@/features/content/contentService';
import { PRODUCT_CONFIG, productOf } from '@/features/products/productService';
import { PostCanvas } from '@/features/templates/PostCanvas';
import { useBrand } from '@/features/templates/useBrand';
import { formatLong, todayIso, type Occurrence } from '@/lib/calendar/engine';
import { GLOSSARY_PREFIX, glossaryPostText } from '@/lib/glossary';
import { mediaUri } from '@/lib/media';
import { pickSamples } from '@/lib/onboarding';
import { fallbackProductText } from '@/lib/products';
import { fallbackExtras } from '@/lib/templates/cards';
import { defaultHeadline, effectiveTemplate, groupOf, isEnabled, type Headline, type TemplateId } from '@/lib/templates/templates';
import { useTheme } from '@/theme';

interface Sample {
  o: Occurrence;
  headline: Headline;
  imageUri: string | null;
  text: string | null;
}

/** İlk kullanım: acentenin kendi rengi, logosu ve şablonlarıyla, yaklaşan günlerden örnek paylaşımlar (yapay zekâ gerekmez). */
export default function SamplesScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { brand, prefs } = useBrand();
  const [samples, setSamples] = useState<Sample[] | null>(null);

  useEffect(() => {
    (async () => {
      await loadTerms(db);
      const [occ, items, albums, profile] = await Promise.all([loadOccurrences(db, todayIso(), 45), getAllPoolItems(db), getAlbums(db).catch(() => []), getProfile(db).catch(() => null)]);
      const photos = albums.length > 0 ? await getAlbumPhotos(db, albums[0].id).catch(() => []) : [];
      const agency = profile?.title || undefined;
      setSamples(
        pickSamples(occ, isGlossaryDay).map((o, i) => {
          const item = items.find((x) => x.dayId === o.dayId && x.occStart === o.start && x.kind === 'image');
          const prod = productOf(o.dayId);
          const term = isGlossaryDay(o.dayId) ? findTerm(o.dayId.slice(GLOSSARY_PREFIX.length)) : undefined;
          const text = term ? glossaryPostText(term, agency) : prod ? fallbackProductText(PRODUCT_CONFIG, prod.product, prod.topic, agency) : null;
          const photo = photos.length > 0 ? photos[i % photos.length].fileName : null;
          return {
            o,
            headline: { ...defaultHeadline(o), card: fallbackExtras(cardSourceOf(o)) },
            imageUri: item ? mediaUri(item.fileName) : photo ? mediaUri(photo) : null,
            text,
          };
        }),
      );
    })();
  }, [db]);

  const canvas = Math.min(width - 2 * t.spacing.lg - 2 * t.spacing.lg, 420);

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader>
        <View style={{ gap: t.spacing.xl }}>
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="title" accessibilityRole="header">
              Örnek paylaşımlar
            </AppText>
            <AppText color="textSecondary">
              Yaklaşan günlerden, sizin renginiz, logonuz ve iletişim bilgilerinizle hazırlanmış örnekler. Gerçek paylaşımlarda görseller yapay zekâ ya da albümünüzden gelir ve konuyla uyumu denetlenir.
            </AppText>
          </View>

          {samples && samples.length === 0 ? (
            <Card>
              <AppText color="textSecondary">Önümüzdeki günlerde örnek gösterilecek içerik bulunamadı.</AppText>
            </Card>
          ) : null}

          {brand && prefs
            ? (samples ?? []).map((s) => {
                const template = effectiveTemplate(null, prefs, s.o.category, `${s.o.dayId}|${s.o.start}`);
                // Görsel yoksa görselsiz de dolu görünen şablonlardan açık olan kullanılır (boş kutu görünmesin).
                const textOnly: TemplateId[] = groupOf(template) === 'bilgi' ? ['liste', 'biliyor'] : ['tebrik', 'filtre'];
                const tpl = s.imageUri ? template : (textOnly.find((id) => isEnabled(prefs, id)) ?? textOnly[0]);
                return (
                  <Card key={`${s.o.dayId}@${s.o.start}`} style={{ gap: t.spacing.md }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.sm }}>
                      <View style={{ flex: 1 }}>
                        <AppText variant="label" numberOfLines={2}>
                          {s.o.name}
                        </AppText>
                        <AppText variant="caption" color="textSecondary">
                          {formatLong(s.o.start)}
                        </AppText>
                      </View>
                      <Badge label={s.o.campaign ? 'Kampanya' : (CATEGORY_LABELS[s.o.category] ?? s.o.category)} tone="info" />
                    </View>
                    <View style={{ alignSelf: 'center', borderRadius: t.radius.md, overflow: 'hidden' }}>
                      <PostCanvas width={canvas} imageUri={s.imageUri} template={tpl} prefs={prefs} brand={brand} headline={s.headline} />
                    </View>
                    {s.text ? (
                      <AppText variant="caption" numberOfLines={6}>
                        {s.text}
                      </AppText>
                    ) : (
                      <AppText variant="caption" color="textSecondary">
                        Paylaşım metni, yapay zekâ ile bu güne özel ve seçtiğiniz tonda yazılır.
                      </AppText>
                    )}
                  </Card>
                );
              })
            : null}

          <Button title="Görselleri hazırlamaya başla" icon="sparkle" onPress={() => router.navigate('/')} />
        </View>
      </Screen>
    </>
  );
}
