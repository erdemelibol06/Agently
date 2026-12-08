import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { deleteMedia } from '@/lib/media';
import { dedupeFiles } from './dedupeImages';

const FLAG = 'media_dedupe_v1';
export const DEDUPE_REPORT_KEY = 'media_dedupe_report';

export interface DedupeReport {
  /** Görseli tekrarlanan geçmiş paylaşım kaydı (düzeltildi). */
  past: number;
  /** Henüz paylaşılmamış, karuselinde aynı görsel iki kez olan içerik (düzeltildi). */
  pending: number;
  /** Zaten paylaşılmış, karuselinde aynı görsel olan içerikler (Facebook/Instagram'da elle düzeltilmeli). */
  shared: { id: number; name: string; sharedAt: string | null }[];
}

const parse = (s: string | null): string[] => {
  try {
    const v = s ? JSON.parse(s) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/**
 * Bir kez çalışır: kayıtlı içeriklerde aynı görselin iki kez bulunduğu karuselleri bulur.
 * Geçmiş paylaşımlar ve henüz paylaşılmamış içerikler düzeltilir (fazla kopya silinir); paylaşılmış olanlar raporlanır.
 */
export async function repairDuplicateImages(db: SQLiteDatabase): Promise<DedupeReport | null> {
  if ((await getSetting(db, FLAG)) === '1') return null;
  const report: DedupeReport = { past: 0, pending: 0, shared: [] };

  const past = await db.getAllAsync<{ id: string; files: string }>("SELECT id, files FROM past_posts WHERE files LIKE '%,%'");
  for (const r of past) {
    const files = parse(r.files);
    if (files.length < 2) continue;
    const { keep, dropped } = await dedupeFiles(files);
    if (dropped.length === 0) continue;
    await db.runAsync('UPDATE past_posts SET files = ? WHERE id = ?', JSON.stringify(keep), r.id);
    deleteMedia(dropped.filter((f) => !keep.includes(f)));
    report.past++;
  }

  const posts = await db.getAllAsync<{ id: number; name: string; status: string; slides: string | null; shared_at: string | null }>(
    "SELECT id, name, status, slides, shared_at FROM posts WHERE COALESCE(kind, 'image') != 'video' AND slides LIKE '%,%'",
  );
  for (const r of posts) {
    const slides = parse(r.slides);
    if (slides.length < 2) continue;
    const { keep, dropped } = await dedupeFiles(slides);
    if (dropped.length === 0) continue;
    if (r.status === 'shared') {
      report.shared.push({ id: r.id, name: r.name, sharedAt: r.shared_at });
      continue;
    }
    await db.runAsync('UPDATE posts SET slides = ?, file_name = ? WHERE id = ?', keep.length > 1 ? JSON.stringify(keep) : null, keep[0], r.id);
    deleteMedia(dropped.filter((f) => !keep.includes(f)));
    report.pending++;
  }

  await setSetting(db, DEDUPE_REPORT_KEY, JSON.stringify(report));
  await setSetting(db, FLAG, '1');
  return report;
}

/** Onarım sonucunu kullanıcıya anlatan metin (bir şey bulunmadıysa null). */
export function dedupeReportText(r: DedupeReport): string | null {
  const parts: string[] = [];
  if (r.past > 0) parts.push(`${r.past} geçmiş paylaşım kaydında tekrar eden görsel kaldırıldı.`);
  if (r.pending > 0) parts.push(`${r.pending} bekleyen içerikte tekrar eden görsel kaldırıldı; bu içerikler tek kopyayla paylaşılacak.`);
  if (r.shared.length > 0) {
    const names = r.shared.slice(0, 5).map((s) => `• ${s.name}`).join('\n');
    parts.push(`Daha önce paylaşılmış ${r.shared.length} içerikte aynı görsel iki kez yer alıyor:\n${names}${r.shared.length > 5 ? '\n…' : ''}\nBu gönderileri Facebook/Instagram'da düzenleyip fazla görseli kaldırabilirsiniz.`);
  }
  return parts.length > 0 ? parts.join('\n\n') : null;
}
