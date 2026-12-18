import type { SQLiteDatabase } from 'expo-sqlite';
import { saveToGallery } from '@/features/gallery/galleryService';
import { addPoolItem } from '@/db/poolRepository';
import { getProfile, getSetting } from '@/db/repositories';
import type { Occurrence } from '@/lib/calendar/engine';
import { makeVideoThumb, mediaUri, newMediaFile } from '@/lib/media';
import { parseProductDayId } from '@/lib/products';
import { creditLine, generalScene, HOLD, MOVE, scene3dFor, type Scene3d } from '@/lib/scenes3d/catalog';
import { animationPlan } from '@/lib/video';
import {
  narrationTexts,
  parseVoice,
  placeSegments,
  planVoiced,
  SEGMENT_BREAK,
  splitSegments,
  VOICE_NAMES,
  VOICE_SETTING,
  type VoiceChoice,
} from '@/lib/voiceover';
import { geminiKey, speak } from './tts';
import { isVideoRenderAvailable, renderSlideshow } from '../../../modules/agently-video';

/** Galeri kaydındaki işaret: "3d:<sahne anahtarı>" (Ses ekle aynı sahneyi seslendirmeyle yeniden çizer). */
export const SCENE_MARK = '3d:';

/** Bu gün için 3D video var mı: 3D sahnesi olan ürün günleri (WEO sahneleri). */
export function has3dVideo(o: Pick<Occurrence, 'dayId'>): boolean {
  return !!scene3dFor(parseProductDayId(o.dayId)?.productId) && isVideoRenderAvailable();
}

/** Anahtardan sahne: ürün kimliği ya da genel-*. */
export function sceneByKey(key: string): Scene3d | null {
  return scene3dFor(key) ?? generalScene(key);
}

export interface Rendered3d {
  fileName: string;
  thumbFile: string | null;
  voiced: boolean;
  note: string | null;
}

/**
 * 3D sahneden kısa Reels: logolu açılış → kamera sahnede durakları dolaşır, her durakta başlık ve açıklama →
 * kapanış cümlesi → iletişim kartı. voice verilmezse kayıtlı ayar kullanılır; seslendirme olmazsa video sessiz
 * hazırlanır ve nedeni note'ta döner.
 */
export async function render3d(db: SQLiteDatabase, def: Scene3d, onStatus: (s: string) => void = () => {}, voiceOverride?: VoiceChoice): Promise<Rendered3d> {
  if (!isVideoRenderAvailable()) throw new Error('Bu tarayıcı video kaydedemiyor. Chrome, Edge ya da Safari\'nin güncel sürümünü kullanın.');
  const { prepare3dSlide } = await import('@/lib/scenes3d/player');
  const profile = await getProfile(db).catch(() => null);
  const color = (profile?.primaryColor ?? '').trim();
  const brand = /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
  const plan = animationPlan({ title: def.intro }, { agencyName: profile?.title, phone: profile?.phone, website: profile?.website, cards: true });
  const intro = plan.find((s) => s.card === 'intro')!;
  const outro = plan.find((s) => s.card === 'outro')!;

  // Seslendirme (Gemini TTS, ücretsiz katman): olmazsa video sessiz hazırlanır ve nedeni bildirilir.
  let note: string | null = null;
  let voiced: { plan: ReturnType<typeof planVoiced>; audio: Float32Array; rate: number } | null = null;
  const voice = voiceOverride ?? parseVoice(await getSetting(db, VOICE_SETTING).catch(() => null));
  if (voice !== 'kapali') {
    const key = await geminiKey();
    if (!key) note = 'Seslendirme için Gemini anahtarı gerekli (Ayarlar > Yapay zekâ modelleri); video sessiz hazırlandı.';
    else {
      try {
        onStatus('Seslendirme hazırlanıyor…');
        const texts = narrationTexts(def, profile?.title);
        const { samples, rate } = await speak(texts.join(SEGMENT_BREAK), VOICE_NAMES[voice], key);
        const segs = splitSegments(samples, rate, texts.map((t) => t.length));
        const p = planVoiced(
          segs.map((g) => g.end - g.start),
          def.chapters.length,
          { intro: intro.duration, outro: outro.duration + 0.5 },
        );
        voiced = { plan: p, audio: placeSegments(samples, rate, segs, p.place, p.total), rate };
      } catch (e) {
        note = `Seslendirme yapılamadı (${(e as Error).message}); video sessiz hazırlandı.`;
      }
    }
  }
  onStatus('3D video hazırlanıyor: sahne yükleniyor ve kare kare çiziliyor (1-3 dakika sürebilir; bu ekranda kalın)…');
  const introDur = voiced?.plan.intro ?? intro.duration;
  const outroDur = voiced?.plan.outro ?? outro.duration + 0.5;
  const live = await prepare3dSlide(def, voiced?.plan.holds);
  const out = newMediaFile('vid', 'mp4');
  const logo = profile?.logoFile ? mediaUri(profile.logoFile) : undefined;
  try {
    await renderSlideshow(
      [
        { uri: '', duration: introDur, text: intro.text, subtext: intro.subtext, card: 'intro' },
        { uri: '', duration: live.duration, live },
        { uri: '', duration: outroDur, text: outro.text, subtext: outro.subtext, card: 'outro', footnote: creditLine(def) },
      ],
      {
        output: out.uri,
        transition: 'fade',
        accent: brand,
        logo,
        cardLogo: logo,
        cardColor: brand,
        audio: voiced ? { samples: voiced.audio, rate: voiced.rate } : undefined,
        onAudio: (ok, codec) => {
          if (voiced && ok && codec === 'opus')
            note = 'Bu tarayıcı sesi Opus biçiminde yazdı; Instagram bu videoyu kabul etmeyebilir. Sorun olursa videoyu iPhone\'da Safari\'den ya da Windows/Mac\'te Chrome\'dan yeniden üretin.';
          if (voiced && !ok) note = 'Bu tarayıcı sesi videoya ekleyemedi; video sessiz kaydedildi. Chrome ya da Safari\'nin güncel sürümünü deneyin.';
        },
      },
    );
  } finally {
    live.dispose();
  }
  // Küçük resim: açılış kartı yerine ilk durak.
  const thumbFile = await makeVideoThumb(out.name, introDur + MOVE + Math.min(HOLD, voiced?.plan.holds[0] ?? HOLD) / 2);
  return { fileName: out.name, thumbFile, voiced: !!voiced && !note?.includes('sessiz'), note };
}

/** Ürün gününün 3D videosu: Havuz'a alternatif olarak ve Galeri'ye eklenir. */
export async function make3dVideo(db: SQLiteDatabase, o: Occurrence, onStatus: (s: string) => void = () => {}): Promise<{ id: number; note: string | null }> {
  const productId = parseProductDayId(o.dayId)?.productId;
  const def = scene3dFor(productId);
  if (!def || !productId) throw new Error('Bu konu için 3D sahne yok.');
  const r = await render3d(db, def, onStatus);
  const id = await addPoolItem(db, {
    dayId: o.dayId,
    occStart: o.start,
    fileName: r.fileName,
    source: 'external',
    providerId: null,
    providerName: '3D video',
    style: null,
    author: null,
    sourceUrl: null,
    kind: 'video',
    thumbFile: r.thumbFile,
  });
  await saveToGallery(db, { fileName: r.fileName, kind: 'video', thumbFile: r.thumbFile, origin: 'generated', topic: o.name, providerName: '3D video', prompt: `${SCENE_MARK}${productId}`, ref: `pool:${id}` });
  return { id, note: r.note };
}
