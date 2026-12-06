import type { SQLiteDatabase } from 'expo-sqlite';
import { getPoolText } from '@/db/contentRepository';
import { approve, ensureCardExtras, ensureText } from '@/features/content/contentService';
import { productOf } from '@/features/products/productService';
import type { Exporter } from '@/features/templates/ExportProvider';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { bulkStatus, type BulkInput } from '@/lib/pool/bulk';
import { checkProductText } from '@/lib/products';
import type { PoolEntry } from './usePoolData';

export interface BulkRow extends BulkInput {
  entry: PoolEntry;
}

export function toBulkRow(e: PoolEntry): BulkRow {
  const body = e.text?.body ?? '';
  const prod = productOf(e.occurrence.dayId);
  return {
    key: e.key,
    start: e.occurrence.start,
    hasPost: !!e.post,
    itemCount: e.items.length,
    hasText: !!body.trim(),
    bannedCount: findBannedPhrases(body).length,
    sourceIssueCount: prod && body ? checkProductText(body, prod.product).length : 0,
    done: e.done,
    entry: e,
  };
}

export type BulkOutcome = { key: string; name: string; ok: true } | { key: string; name: string; ok: false; reason: string };

/** Seçilen günleri sırayla onaylar: metni yoksa yazar, seçili (yoksa ilk) görseli şablonla kaydeder, Hazır'a ekler. */
export async function bulkApprove(
  db: SQLiteDatabase,
  exporter: Exporter,
  rows: BulkRow[],
  onProgress: (done: number, total: number, name: string) => void,
  shouldStop: () => boolean,
): Promise<BulkOutcome[]> {
  const out: BulkOutcome[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (shouldStop()) break;
    const { entry } = rows[i];
    const o = entry.occurrence;
    onProgress(i, rows.length, o.name);
    try {
      const item = entry.selected ?? entry.items[0];
      if (!item) {
        out.push({ key: entry.key, name: o.name, ok: false, reason: 'Görsel yok' });
        continue;
      }
      await ensureText(db, o);
      const text = await getPoolText(db, o.dayId, o.start);
      if (!text?.body?.trim()) {
        out.push({ key: entry.key, name: o.name, ok: false, reason: 'Metin yazılamadı (yapay zekâ anahtarı girilmemiş ya da kota dolmuş olabilir)' });
        continue;
      }
      // Metin yeni yazıldıysa denetimler yeniden yapılır.
      const status = bulkStatus({ ...toBulkRow({ ...entry, text }), itemCount: entry.items.length });
      if (status === 'banned') {
        out.push({ key: entry.key, name: o.name, ok: false, reason: "Metinde kullanılmaması gereken ifade var; Havuz'da düzenleyin" });
        continue;
      }
      if (status === 'source') {
        out.push({ key: entry.key, name: o.name, ok: false, reason: "Metinde kaynakta olmayan ifade var; Havuz'da kontrol edin" });
        continue;
      }
      await ensureCardExtras(db, o).catch(() => {});
      const r = await approve(db, exporter, o, item, entry.items);
      out.push(r.ok ? { key: entry.key, name: o.name, ok: true } : { key: entry.key, name: o.name, ok: false, reason: r.message });
    } catch (e) {
      out.push({ key: entry.key, name: o.name, ok: false, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  onProgress(out.length, rows.length, '');
  return out;
}
