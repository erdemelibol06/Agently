import type { SQLiteDatabase } from 'expo-sqlite';
import { saveToGallery } from '@/features/gallery/galleryService';
import { addPoolItem } from '@/db/poolRepository';
import { getProfile } from '@/db/repositories';
import type { Occurrence } from '@/lib/calendar/engine';
import { makeVideoThumb, mediaUri, newMediaFile } from '@/lib/media';
import { parseProductDayId } from '@/lib/products';
import { creditLine, HOLD, MOVE, scene3dFor } from '@/lib/scenes3d/catalog';
import { animationPlan } from '@/lib/video';
import { isVideoRenderAvailable, renderSlideshow } from '../../../modules/agently-video';

/** Bu gün için 3D video var mı: 3D sahnesi olan ürün günleri (WEO sahneleri). */
export function has3dVideo(o: Pick<Occurrence, 'dayId'>): boolean {
  return !!scene3dFor(parseProductDayId(o.dayId)?.productId) && isVideoRenderAvailable();
}

/**
 * Ürünün 3D sahnesinden kısa Reels: logolu açılış → kamera sahnede teminatları dolaşır, her durakta teminatın adı
 * ve açıklaması → kapanış cümlesi → iletişim kartı. Ücretsiz, yapay zekâ kullanmaz; Havuz'a alternatif olarak eklenir.
 */
export async function make3dVideo(db: SQLiteDatabase, o: Occurrence): Promise<number> {
  const def = scene3dFor(parseProductDayId(o.dayId)?.productId);
  if (!def) throw new Error('Bu konu için 3D sahne yok.');
  if (!isVideoRenderAvailable()) throw new Error('Bu tarayıcı video kaydedemiyor. Chrome, Edge ya da Safari\'nin güncel sürümünü kullanın.');
  const { prepare3dSlide } = await import('@/lib/scenes3d/player');
  const profile = await getProfile(db).catch(() => null);
  const color = (profile?.primaryColor ?? '').trim();
  const brand = /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
  const plan = animationPlan({ title: o.name }, { agencyName: profile?.title, phone: profile?.phone, website: profile?.website, cards: true });
  const intro = plan.find((s) => s.card === 'intro')!;
  const outro = plan.find((s) => s.card === 'outro')!;
  const live = await prepare3dSlide(def);
  const out = newMediaFile('vid', 'mp4');
  const logo = profile?.logoFile ? mediaUri(profile.logoFile) : undefined;
  try {
    await renderSlideshow(
      [
        { uri: '', duration: intro.duration, text: intro.text, subtext: intro.subtext, card: 'intro' },
        { uri: '', duration: live.duration, live },
        { uri: '', duration: outro.duration + 0.5, text: outro.text, subtext: outro.subtext, card: 'outro', footnote: creditLine(def) },
      ],
      { output: out.uri, transition: 'fade', accent: brand, logo, cardLogo: logo, cardColor: brand },
    );
  } finally {
    live.dispose();
  }
  // Küçük resim: açılış kartı yerine ilk teminat durağı.
  const thumbFile = await makeVideoThumb(out.name, intro.duration + MOVE + HOLD / 2);
  const id = await addPoolItem(db, {
    dayId: o.dayId,
    occStart: o.start,
    fileName: out.name,
    source: 'external',
    providerId: null,
    providerName: '3D video',
    style: null,
    author: null,
    sourceUrl: null,
    kind: 'video',
    thumbFile,
  });
  await saveToGallery(db, { fileName: out.name, kind: 'video', thumbFile, origin: 'generated', topic: o.name, ref: `pool:${id}` });
  return id;
}
