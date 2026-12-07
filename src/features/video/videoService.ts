import { saveToGallery } from '@/features/gallery/galleryService';
import type { SQLiteDatabase } from 'expo-sqlite';
import { addCustomDay } from '@/db/calendarRepository';
import { addPoolItem, ensurePoolDay, setPoolDayStatus } from '@/db/poolRepository';
import { getProfile } from '@/db/repositories';
import { generateText } from '@/features/ai/aiService';
import { chainFailureText } from '@/features/ai/AttemptList';
import { CUSTOM_PREFIX } from '@/features/calendar/definitions';
import { findOccurrence } from '@/features/calendar/occurrences';
import { cardSourceOf, ensureText } from '@/features/content/contentService';
import type { IsoDate, Occurrence } from '@/lib/calendar/engine';
import { keyOf } from '@/lib/pool/plan';
import { fallbackExtras } from '@/lib/templates/cards';
import { buildVideoScriptRequest, fallbackVideoScript, parseVideoScript, type VideoScript, type VideoSource } from '@/lib/video';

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
export async function addVideoToDay(db: SQLiteDatabase, o: Occurrence, fileName: string, thumbFile: string | null, onlyVideo = false): Promise<string> {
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
  await saveToGallery(db, { fileName, kind: 'video', thumbFile, origin: 'uploaded', topic: o.name, ref: `pool:${poolId}` });
  await ensureText(db, o);
  return keyOf(o.dayId, o.start);
}
