import type { SQLiteDatabase } from 'expo-sqlite';
import { addIntro, getIntros, removeIntro } from '@/db/introRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { generateImage } from '@/features/ai/aiService';
import { loadBrand, loadTemplatePrefs } from '@/features/templates/useBrand';
import type { IntroExportJob } from '@/features/templates/ExportProvider';
import { INTRO_AVOID, INTRO_BATCH, introBrief, parseIntroPrefs, type IntroLayout, type IntroPrefs } from '@/lib/intro';
import { deleteMedia, mediaUri, pickVideo } from '@/lib/media';

const PREFS_KEY = 'intro_prefs';
const COUNTER_KEY = 'intro_counter';

export async function loadIntroPrefs(db: SQLiteDatabase): Promise<IntroPrefs> {
  return parseIntroPrefs(await getSetting(db, PREFS_KEY));
}

export async function saveIntroPrefs(db: SQLiteDatabase, prefs: IntroPrefs): Promise<void> {
  await setSetting(db, PREFS_KEY, JSON.stringify(prefs));
}

type IntroExporter = (job: IntroExportJob) => Promise<string>;

export interface GenerateProgress {
  done: number;
  total: number;
}

export type GenerateResult = { ok: true; created: number; failed: number } | { ok: false; message: string };

/**
 * Yapay zekâ ile `INTRO_BATCH` intro hazırlar: arka plan görseli üretilir, logo/ad/iletişim şablonla basılır.
 * Görsel kotası biterse zincir stok fotoğrafa geçer (Ayarlar > Yapay zekâ sırası).
 */
export async function generateIntros(db: SQLiteDatabase, exporter: IntroExporter, onProgress?: (p: GenerateProgress) => void): Promise<GenerateResult> {
  const [brand, prefs] = await Promise.all([loadBrand(db), loadIntroPrefs(db)]);
  let counter = Number((await getSetting(db, COUNTER_KEY)) ?? '0') || 0;
  let created = 0;
  let lastMessage = '';
  for (let i = 0; i < INTRO_BATCH; i++) {
    onProgress?.({ done: i, total: INTRO_BATCH });
    const brief = introBrief(counter);
    counter++;
    const r = await generateImage(db, { prompt: brief.prompt, stockQuery: brief.stockQuery, avoid: INTRO_AVOID });
    if (!r.ok) {
      lastMessage =
        r.reason === 'no-provider' ? 'Görsel hizmeti ayarlanmamış.' : r.reason === 'all-exhausted' ? 'Görsel hizmetlerinin bugünkü kotası doldu.' : 'Görsel hizmetlerine ulaşılamadı.';
      if (r.reason !== 'all-failed') break;
      continue;
    }
    try {
      const fileName = await exporter({ kind: 'intro', imageUri: mediaUri(r.value.fileName), layout: brief.layout, brand, slogan: prefs.slogan, plate: (await loadTemplatePrefs(db)).logoPlate });
      await addIntro(db, { kind: 'image', fileName, sourceFile: r.value.fileName, layout: brief.layout, providerName: r.used.providerName, durationMs: null });
      created++;
    } catch (e) {
      deleteMedia(r.value.fileName);
      lastMessage = `Intro kaydedilemedi: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  await setSetting(db, COUNTER_KEY, String(counter));
  onProgress?.({ done: INTRO_BATCH, total: INTRO_BATCH });
  if (created === 0) return { ok: false, message: lastMessage || 'Intro üretilemedi.' };
  return { ok: true, created, failed: INTRO_BATCH - created };
}

/** Logo, renk ya da slogan değişince fotoğraf introları yeni bilgilerle yeniden basılır. */
export async function redrawIntros(db: SQLiteDatabase, exporter: IntroExporter): Promise<number> {
  const [brand, prefs, intros] = await Promise.all([loadBrand(db), loadIntroPrefs(db), getIntros(db)]);
  let n = 0;
  for (const it of intros) {
    if (it.kind !== 'image' || !it.sourceFile) continue;
    const fileName = await exporter({ kind: 'intro', imageUri: mediaUri(it.sourceFile), layout: (it.layout ?? 'merkez') as IntroLayout, brand, slogan: prefs.slogan, plate: (await loadTemplatePrefs(db)).logoPlate });
    await db.runAsync('UPDATE intros SET file_name = ? WHERE id = ?', fileName, it.id);
    deleteMedia(it.fileName);
    n++;
  }
  return n;
}

/** Canva, CapCut vb. ile hazırlanmış bir video introyu galeriden ekler. */
export async function addVideoIntro(db: SQLiteDatabase): Promise<'ok' | 'cancelled' | 'denied'> {
  const r = await pickVideo('intro-video');
  if (r.status !== 'ok') return r.status;
  await addIntro(db, { kind: 'video', fileName: r.fileName, sourceFile: null, layout: null, providerName: null, durationMs: r.durationMs });
  return 'ok';
}

export async function deleteIntro(db: SQLiteDatabase, id: number): Promise<void> {
  for (const f of await removeIntro(db, id)) deleteMedia(f);
}
