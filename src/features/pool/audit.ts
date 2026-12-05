import type { SQLiteDatabase } from 'expo-sqlite';
import { getUncheckedItems, markChecked, removePoolItem, setPoolDayStatus } from '@/db/poolRepository';
import { dayContextOf } from '@/features/ai/samples';
import { checkRelevance, visionCheckers } from '@/features/ai/vision';
import { findOccurrence } from '@/features/calendar/occurrences';
import { deleteMedia } from '@/lib/media';

export interface AuditResult {
  checked: number;
  removed: number;
  /** Denetim yapılamadıysa sebebi. */
  stopped?: string;
}

/**
 * Önceki sürümde denetlenmeden Havuz'a girmiş görselleri denetler. Konuyla ilgisiz bulunanlar silinir ve
 * o gün yeniden üretim sırasına alınır (yeni görseller denetlenerek gelir).
 */
export async function auditExistingImages(db: SQLiteDatabase, onProgress?: (done: number, total: number) => void): Promise<AuditResult> {
  const items = await getUncheckedItems(db);
  const checkers = await visionCheckers(db);
  if (checkers.length === 0) return { checked: 0, removed: 0, stopped: 'Görsel denetimi için Google Gemini (ya da Groq) anahtarı gerekli.' };
  let removed = 0;
  let checked = 0;
  for (const item of items) {
    onProgress?.(checked, items.length);
    const o = await findOccurrence(db, item.dayId, item.occStart);
    if (!o) continue;
    const ctx = dayContextOf(o);
    const r = await checkRelevance(db, item.fileName, { name: o.name, description: ctx.description, category: ctx.category, solemn: ctx.solemn, scene: ctx.visual?.scene }, checkers);
    if (r.status === 'unavailable') return { checked, removed, stopped: r.message };
    checked++;
    if (r.status === 'accepted') {
      await markChecked(db, item.id);
      continue;
    }
    deleteMedia(await removePoolItem(db, item.id));
    await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'pending' });
    removed++;
  }
  onProgress?.(checked, items.length);
  return { checked, removed };
}
