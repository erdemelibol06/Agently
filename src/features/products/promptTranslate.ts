import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { generateText } from '@/features/ai/aiService';
import { buildSceneTrRequest, looksTurkish, parseSceneTr } from '@/lib/productPrompts';

const KEY = 'scene_tr_cache';
/** Önbellek sınırı: en son çevrilenler tutulur. */
const MAX_CACHE = 1500;
const BATCH = 10;

export async function loadSceneTr(db: SQLiteDatabase): Promise<Record<string, string>> {
  try {
    const v = JSON.parse((await getSetting(db, KEY)) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Eksik çevirileri yapay zekâyla tamamlar (Türkçe yazılmış sahneler atlanır) ve önbelleği döndürür. */
export async function translateScenes(db: SQLiteDatabase, scenes: readonly string[]): Promise<Record<string, string>> {
  const cache = await loadSceneTr(db);
  const missing = [...new Set(scenes.map((s) => s.trim()).filter((s) => s && !cache[s] && !looksTurkish(s)))];
  if (missing.length === 0) return cache;
  // Ürün başına 30+ sahne var: yanıt kesilmesin diye parça parça çevrilir.
  for (let i = 0; i < missing.length; i += BATCH) {
    const part = missing.slice(i, i + BATCH);
    const r = await generateText(db, buildSceneTrRequest(part));
    if (!r.ok) throw new Error('Çeviri için metin yapay zekâsına ulaşılamadı. Ayarlar > Yapay zekâ modellerinde ücretsiz bir metin anahtarı (ör. Gemini) girin.');
    const tr = parseSceneTr(r.value.text, part.length);
    if (tr.length === 0) throw new Error('Çeviri okunamadı. Biraz sonra yeniden deneyin.');
    part.forEach((s, j) => (cache[s] = tr[j]));
  }
  const entries = Object.entries(cache);
  const trimmed = Object.fromEntries(entries.slice(Math.max(0, entries.length - MAX_CACHE)));
  await setSetting(db, KEY, JSON.stringify(trimmed));
  return trimmed;
}
