import { Platform } from 'react-native';
import { saveToGallery } from '@/features/gallery/galleryService';
import type { SQLiteDatabase } from 'expo-sqlite';
import { addCustomDay } from '@/db/calendarRepository';
import { addPoolItem, ensurePoolDay, setPoolDayStatus } from '@/db/poolRepository';
import { getProfile } from '@/db/repositories';
import { generateImage, generateText } from '@/features/ai/aiService';
import { chainFailureText } from '@/features/ai/AttemptList';
import { CUSTOM_PREFIX } from '@/features/calendar/definitions';
import { findOccurrence } from '@/features/calendar/occurrences';
import { cardSourceOf, ensureText } from '@/features/content/contentService';
import type { IsoDate, Occurrence } from '@/lib/calendar/engine';
import { keyOf } from '@/lib/pool/plan';
import { fallbackExtras } from '@/lib/templates/cards';
import { animationPlan, buildVideoScriptRequest, fallbackVideoScript, imagePromptOf, parseVideoScript, parseVideoStyle, planSeconds, slidePlan, slideshowStyleOptions, stockQueryOf, type VideoScript, type VideoSource, type VideoStyle } from '@/lib/video';
import { getSetting, setSetting } from '@/db/repositories';
import { deleteMedia, makeVideoThumb, mediaUri, newMediaFile } from '@/lib/media';
import { isVideoRenderAvailable, renderSlideshow } from '../../../modules/agently-video';

export { isVideoRenderAvailable };

export function videoSourceOf(o: Occurrence): VideoSource {
  const card = cardSourceOf(o);
  const scenes = o.visual ? [o.visual.scene, ...(o.visual.scenes ?? []).map((s) => s.scene)] : [];
  return { ...card, scenes, points: fallbackExtras(card).points };
}

/**
 * Konunun video senaryosu: yapay zekâ yazar (okunamayan yanıtta bir kez daha istenir); olmazsa günün sahnelerinden
 * basit senaryo ve nedeni (`notice`) döner — ekranda gösterilir, sessizce hazır kalıba düşülmez.
 */
export async function writeVideoScript(db: SQLiteDatabase, o: Occurrence): Promise<{ script: VideoScript; providerName: string | null; notice: string | null }> {
  const src = videoSourceOf(o);
  const req = buildVideoScriptRequest(src);
  let notice: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await generateText(db, attempt === 0 ? req : { ...req, system: `${req.system}\nÖNEMLİ: Yanıtın YALNIZCA geçerli JSON olsun; tam 3 sahne yaz, açıklama ekleme.` });
    if (!r.ok) {
      notice = chainFailureText(r.reason);
      break;
    }
    const parsed = parseVideoScript(r.value.text);
    if (parsed) return { script: parsed, providerName: r.used.providerName, notice: null };
    notice = `${r.used.providerName} yanıtı senaryo olarak okunamadı.`;
  }
  const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
  return { script: fallbackVideoScript(src, agencyName), providerName: null, notice };
}

/** Takvimde olmayan bir konu için o güne tek seferlik içerik oluşturur. */
export async function createTopicDay(db: SQLiteDatabase, topic: string, date: IsoDate, note: string): Promise<Occurrence | null> {
  const id = await addCustomDay(db, { name: topic.trim(), date, yearly: false, note: note.trim() || `Video konusu: ${topic.trim()}` });
  return findOccurrence(db, `${CUSTOM_PREFIX}${id}`, date);
}

/** Videoyu güne ekler; günün paylaşım metni ve hashtagleri yoksa hazırlanır. Havuz anahtarını döndürür. */
export async function addVideoToDay(db: SQLiteDatabase, o: Occurrence, fileName: string, thumbFile: string | null, onlyVideo = false, origin: 'uploaded' | 'generated' = 'uploaded'): Promise<string> {
  // Yalnızca video için açılan konularda ayrıca görsel üretilmez (kota harcanmaz).
  if (onlyVideo) await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'done' });
  else await ensurePoolDay(db, o.dayId, o.start, o.end);
  const poolId = await addPoolItem(db, {
    dayId: o.dayId,
    occStart: o.start,
    fileName,
    source: 'external',
    providerId: null,
    providerName: 'Video',
    style: null,
    author: null,
    sourceUrl: null,
    kind: 'video',
    thumbFile,
  });
  await saveToGallery(db, { fileName, kind: 'video', thumbFile, origin, topic: o.name, ref: `pool:${poolId}` });
  await ensureText(db, o);
  return keyOf(o.dayId, o.start);
}

export type VideoMakeStep = { phase: 'image'; index: number; total: number } | { phase: 'render' };

export interface MadeVideo {
  fileName: string;
  thumbFile: string | null;
  seconds: number;
  /** Sahne görsellerini üreten modeller (ör. "Cloudflare Lucid, Pexels"). */
  providers: string[];
}

/**
 * Senaryodan video: her sahne için ücretsiz görsel modelleriyle (Ayarlar > Yapay zekâ sırası) dikey görsel üretilir,
 * yerel modül görselleri yavaş yakınlaşma ve ekran yazılarıyla 9:16 videoya dönüştürür. Yalnızca TestFlight/EAS
 * sürümünde çalışır (Expo Go'da yerel modül yok).
 */
export async function makeAiVideo(db: SQLiteDatabase, script: VideoScript, onStep?: (s: VideoMakeStep) => void): Promise<MadeVideo> {
  if (!isVideoRenderAvailable()) throw new Error('Video oluşturma bu cihazda yapılamıyor. iPhone uygulamasında ya da web sürümünde (Chrome, Edge veya Safari) deneyin.');
  const images: string[] = [];
  const providers = new Set<string>();
  try {
    for (let i = 0; i < script.shots.length; i++) {
      onStep?.({ phase: 'image', index: i + 1, total: script.shots.length });
      const shot = script.shots[i];
      const r = await generateImage(db, { prompt: imagePromptOf(shot), stockQuery: stockQueryOf(shot) });
      if (!r.ok) {
        if (images.length >= 2) break; // En az iki sahneyle yine de video yapılır.
        throw new Error(`Sahne görseli üretilemedi: ${chainFailureText(r.reason)}`);
      }
      images.push(r.value.fileName);
      providers.add(r.used.providerName);
    }
    const profile = await getProfile(db).catch(() => null);
    const agencyName = profile?.title ?? '';
    const style = await getVideoStyle(db);
    const plan = slidePlan({ ...script, shots: script.shots.slice(0, images.length) }, images.length, agencyName);
    onStep?.({ phase: 'render' });
    const out = newMediaFile('vid', 'mp4');
    await renderSlideshow(
      plan.map((p) => ({ uri: mediaUri(images[p.image]), duration: p.duration, text: p.text, subtext: p.subtext })),
      { output: out.uri, ...slideshowStyleOptions(style, { primary: profile?.primaryColor, logoUri: profile?.logoFile ? mediaUri(profile.logoFile) : null }) },
    );
    return { fileName: out.name, thumbFile: await makeVideoThumb(out.name), seconds: planSeconds(plan), providers: [...providers] };
  } finally {
    deleteMedia(images); // Sahne görselleri videoya işlendi; telefonda yer kaplamasın.
  }
}

const STYLE_KEY = 'video_style';

/** Uygulamada oluşturulan videonun kurgu stili (geçiş, marka rengi, logo, ilerleme çubuğu). */
export async function getVideoStyle(db: SQLiteDatabase): Promise<VideoStyle> {
  return parseVideoStyle(await getSetting(db, STYLE_KEY).catch(() => null));
}

export async function saveVideoStyle(db: SQLiteDatabase, style: VideoStyle): Promise<void> {
  await setSetting(db, STYLE_KEY, JSON.stringify(style));
}

/**
 * Havuz: seçilen görselden ücretsiz animasyon (telefonda, ~7,5 sn, 9:16). Günün alternatiflerine video olarak eklenir;
 * seçilip onaylanırsa görselin yerine Reels olarak paylaşılır. Görsel olduğu gibi kalır.
 */
export async function animateImage(db: SQLiteDatabase, o: Occurrence, imageFile: string, headline: { title: string; subtitle?: string }): Promise<number> {
  if (!isVideoRenderAvailable()) throw new Error('Animasyon bu cihazda yapılamıyor. iPhone uygulamasında ya da web sürümünde (Chrome, Edge veya Safari) deneyin.');
  const profile = await getProfile(db).catch(() => null);
  const style = await getVideoStyle(db);
  const quiet = o.tone === 'solemn' || o.category === 'dini' || o.category === 'milli';
  // Açılış ve kapanış kartları web'de çizilir (iPhone uygulamasında yeni sürüme kadar görselin üstünde yazı).
  const cards = Platform.OS === 'web';
  const plan = animationPlan(headline, { agencyName: profile?.title, phone: profile?.phone, website: profile?.website, quiet, cards });
  const out = newMediaFile('vid', 'mp4');
  const color = (profile?.primaryColor ?? '').trim();
  await renderSlideshow(
    plan.map((s) => ({ uri: mediaUri(imageFile), duration: s.duration, text: s.text, subtext: s.subtext, card: s.card })),
    {
      output: out.uri,
      ...slideshowStyleOptions(style, { primary: profile?.primaryColor, logoUri: profile?.logoFile ? mediaUri(profile.logoFile) : null }),
      ...(cards ? { cardLogo: profile?.logoFile ? mediaUri(profile.logoFile) : undefined, cardColor: /^#[0-9a-f]{6}$/i.test(color) ? color : undefined } : {}),
    },
  );
  const thumbFile = await makeVideoThumb(out.name);
  const id = await addPoolItem(db, {
    dayId: o.dayId,
    occStart: o.start,
    fileName: out.name,
    source: 'external',
    providerId: null,
    providerName: 'Animasyon',
    style: null,
    author: null,
    sourceUrl: null,
    kind: 'video',
    thumbFile,
  });
  await saveToGallery(db, { fileName: out.name, kind: 'video', thumbFile, origin: 'generated', topic: o.name, ref: `pool:${id}` });
  return id;
}
