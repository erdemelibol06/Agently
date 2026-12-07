/**
 * Toplu hazırlama: önümüzdeki günlerin Havuz içeriklerini tek seferde onaylamak için
 * her günün durumunu belirler (saf mantık).
 */

export const BULK_DAYS = 14;

export type BulkStatus =
  /** Görsel ve metin hazır; onaylanabilir. */
  | 'ready'
  /** Görsel hazır, metin yok; onaylarken yazılır. */
  | 'needs-text'
  /** Metinde yasaklı ifade var; Havuz'da düzenlenmeli. */
  | 'banned'
  /** Ürün içeriğinde kaynakta olmayan ifade var; Havuz'da kontrol edilmeli. */
  | 'source'
  /** Görsel üretiliyor ya da sırada. */
  | 'waiting'
  /** Görsel üretilemedi (uygun görsel bulunamadı). */
  | 'no-image';

export interface BulkInput {
  key: string;
  start: string;
  hasPost: boolean;
  itemCount: number;
  hasText: boolean;
  bannedCount: number;
  sourceIssueCount: number;
  /** Üretim bitti mi (görsel üretilemediyse true ve itemCount 0). */
  done: boolean;
}

export function bulkStatus(e: BulkInput): BulkStatus {
  if (e.itemCount === 0) return e.done ? 'no-image' : 'waiting';
  if (!e.hasText) return 'needs-text';
  if (e.bannedCount > 0) return 'banned';
  if (e.sourceIssueCount > 0) return 'source';
  return 'ready';
}

/** Toplu onaya girebilen durumlar. */
export const SELECTABLE: BulkStatus[] = ['ready', 'needs-text'];

export const BULK_STATUS_LABELS: Record<BulkStatus, string> = {
  ready: 'Onaylanabilir',
  'needs-text': 'Metin yazılacak',
  banned: "Metni düzenleyin (Havuz'da)",
  source: "Kaynak kontrolü (Havuz'da)",
  waiting: 'Görsel hazırlanıyor',
  'no-image': 'Uygun görsel bulunamadı',
};

/** Önümüzdeki `days` gün içinde onaylanmamış günler, tarih sırasıyla. */
export function bulkWindow<T extends BulkInput>(entries: T[], today: string, days = BULK_DAYS): T[] {
  const end = addDaysIso(today, days - 1);
  return entries.filter((e) => !e.hasPost && e.start >= today && e.start <= end).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** Varsayılan seçim: onaylanabilir günlerin tamamı. */
export function defaultSelection(entries: BulkInput[]): Set<string> {
  return new Set(entries.filter((e) => SELECTABLE.includes(bulkStatus(e))).map((e) => e.key));
}

function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
