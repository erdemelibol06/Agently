import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * İçerik Havuzu. Bir "gün" = özel günün kimliği + o yılki başlangıç tarihi.
 * Yalnızca dosya adı, kaynak ve tarih tutulur; kişisel veri yoktur.
 */

export type PoolSource = 'ai' | 'stock' | 'external' | 'album' | 'gallery';
/** done: 3 alternatif üretimi bitti (sonradan kaldırılanlar yeniden üretilmez). */
export type PoolDayStatus = 'pending' | 'done';

export interface PoolItem {
  id: number;
  dayId: string;
  occStart: string;
  fileName: string;
  source: PoolSource;
  providerId: string | null;
  providerName: string | null;
  style: number | null;
  author: string | null;
  sourceUrl: string | null;
  selected: boolean;
  /** Bu görsel için seçilen şablon; null ise varsayılan. */
  template: string | null;
  /** Hazır video ise 'video' (şablon uygulanmaz, olduğu gibi paylaşılır). */
  kind: MediaKind;
  /** Videonun küçük resmi. */
  thumbFile: string | null;
}

export type MediaKind = 'image' | 'video';

export interface PoolDay {
  dayId: string;
  occStart: string;
  occEnd: string;
  status: PoolDayStatus;
  /** Kaldırılan görseli üreten sağlayıcı; yerine üretilecek görselde sıranın sonuna alınır. */
  avoidProvider?: string | null;
  /** Havuz'da seçilen paylaşım saati ("HH:MM"). */
  shareTime?: string | null;
  /** Paylaşım günü (YYYY-MM-DD); boşsa özel günün ilk günü. */
  shareDate?: string | null;
  /** Görsel üretilemediyse sebebi: "no-match:N" (N görsel denetimde elendi), "no-brief", "failed". */
  imageNote?: string | null;
}

interface ItemRow {
  id: number;
  day_id: string;
  occ_start: string;
  file_name: string;
  source: PoolSource;
  provider_id: string | null;
  provider_name: string | null;
  style: number | null;
  author: string | null;
  source_url: string | null;
  selected: number;
  template: string | null;
  kind: MediaKind | null;
  thumb_file: string | null;
}

const toItem = (r: ItemRow): PoolItem => ({
  id: r.id,
  dayId: r.day_id,
  occStart: r.occ_start,
  fileName: r.file_name,
  source: r.source,
  providerId: r.provider_id,
  providerName: r.provider_name,
  style: r.style,
  author: r.author,
  sourceUrl: r.source_url,
  selected: r.selected === 1,
  template: r.template,
  kind: r.kind === 'video' ? 'video' : 'image',
  thumbFile: r.thumb_file ?? null,
});

export const poolKey = (dayId: string, occStart: string) => `${dayId}@${occStart}`;

export async function getAllPoolItems(db: SQLiteDatabase): Promise<PoolItem[]> {
  const rows = await db.getAllAsync<ItemRow>('SELECT * FROM pool_items ORDER BY occ_start, id');
  return rows.map(toItem);
}

export async function getPoolItems(db: SQLiteDatabase, dayId: string, occStart: string): Promise<PoolItem[]> {
  const rows = await db.getAllAsync<ItemRow>('SELECT * FROM pool_items WHERE day_id = ? AND occ_start = ? ORDER BY id', dayId, occStart);
  return rows.map(toItem);
}

export async function addPoolItem(
  db: SQLiteDatabase,
  item: Omit<PoolItem, 'id' | 'selected' | 'template' | 'kind' | 'thumbFile'> & { kind?: MediaKind; thumbFile?: string | null },
): Promise<number> {
  // Yeni görsel, o günde en son seçilen şablonla gelir (ör. yeniden üretilen görsel karusel olarak kalır).
  const last = await db.getFirstAsync<{ template: string | null }>(
    'SELECT template FROM pool_items WHERE day_id = ? AND occ_start = ? AND template IS NOT NULL ORDER BY id DESC LIMIT 1',
    item.dayId,
    item.occStart,
  );
  const r = await db.runAsync(
    'INSERT INTO pool_items (day_id, occ_start, file_name, source, provider_id, provider_name, style, author, source_url, kind, thumb_file, template) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    item.dayId,
    item.occStart,
    item.fileName,
    item.source,
    item.providerId,
    item.providerName,
    item.style,
    item.author,
    item.sourceUrl,
    item.kind ?? 'image',
    item.thumbFile ?? null,
    (item.kind ?? 'image') === 'image' ? (last?.template ?? null) : null,
  );
  return r.lastInsertRowId;
}

/** Görseli havuzdan kaldırır; stok görselse adresi bir daha gelmemesi için kaydedilir. Silinecek dosya adlarını döndürür. */
export async function removePoolItem(db: SQLiteDatabase, id: number): Promise<string[]> {
  const row = await db.getFirstAsync<ItemRow>('SELECT * FROM pool_items WHERE id = ?', id);
  if (!row) return [];
  await db.withTransactionAsync(async () => {
    if (row.source_url) await db.runAsync('INSERT OR IGNORE INTO pool_rejected (source_url) VALUES (?)', row.source_url);
    await db.runAsync('DELETE FROM pool_items WHERE id = ?', id);
  });
  return row.thumb_file ? [row.file_name, row.thumb_file] : [row.file_name];
}

export async function setSelected(db: SQLiteDatabase, id: number, value: boolean): Promise<void> {
  const row = await db.getFirstAsync<ItemRow>('SELECT * FROM pool_items WHERE id = ?', id);
  if (!row) return;
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE pool_items SET selected = 0 WHERE day_id = ? AND occ_start = ?', row.day_id, row.occ_start);
    if (value) await db.runAsync('UPDATE pool_items SET selected = 1 WHERE id = ?', id);
  });
}

export async function setItemTemplate(db: SQLiteDatabase, id: number, template: string | null): Promise<void> {
  await db.runAsync('UPDATE pool_items SET template = ? WHERE id = ?', template, id);
}

/** Görsel denetiminden geçti olarak işaretler. */
export async function markChecked(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE pool_items SET checked = 1 WHERE id = ?', id);
}

/** Önceki sürümden kalan, denetlenmemiş yapay zekâ ve stok görselleri (seçilmemiş olanlar). */
export async function getUncheckedItems(db: SQLiteDatabase): Promise<PoolItem[]> {
  const rows = await db.getAllAsync<ItemRow>("SELECT * FROM pool_items WHERE checked = 0 AND selected = 0 AND source IN ('ai', 'stock') AND kind = 'image' ORDER BY id");
  return rows.map(toItem);
}

/** Denetimde elenen stok fotoğraf bir daha önerilmesin. */
export async function rejectUrl(db: SQLiteDatabase, url: string): Promise<void> {
  await db.runAsync('INSERT OR IGNORE INTO pool_rejected (source_url) VALUES (?)', url);
}

export async function getRejectedUrls(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ source_url: string }>('SELECT source_url FROM pool_rejected');
  return rows.map((r) => r.source_url);
}

export async function getPoolDays(db: SQLiteDatabase): Promise<PoolDay[]> {
  const rows = await db.getAllAsync<{
    day_id: string;
    occ_start: string;
    occ_end: string;
    status: PoolDayStatus;
    avoid_provider: string | null;
    share_time: string | null;
    share_date: string | null;
    image_note: string | null;
  }>('SELECT * FROM pool_days');
  return rows.map((r) => ({
    dayId: r.day_id,
    occStart: r.occ_start,
    occEnd: r.occ_end,
    status: r.status,
    avoidProvider: r.avoid_provider,
    shareTime: r.share_time,
    shareDate: r.share_date,
    imageNote: r.image_note,
  }));
}

export async function getShareTime(db: SQLiteDatabase, dayId: string, occStart: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ share_time: string | null }>('SELECT share_time FROM pool_days WHERE day_id = ? AND occ_start = ?', dayId, occStart);
  return r?.share_time ?? null;
}

export async function getShareDate(db: SQLiteDatabase, dayId: string, occStart: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ share_date: string | null }>('SELECT share_date FROM pool_days WHERE day_id = ? AND occ_start = ?', dayId, occStart);
  return r?.share_date ?? null;
}

/** Havuz'da seçilen paylaşım gününü kaydeder (null: özel günün kendisi). */
export async function setShareDate(db: SQLiteDatabase, dayId: string, occStart: string, occEnd: string, date: string | null): Promise<void> {
  await db.runAsync(
    `INSERT INTO pool_days (day_id, occ_start, occ_end, status, share_date) VALUES (?, ?, ?, 'pending', ?)
     ON CONFLICT(day_id, occ_start) DO UPDATE SET share_date = excluded.share_date`,
    dayId,
    occStart,
    occEnd,
    date,
  );
}

/** Havuz'da seçilen paylaşım saatini kaydeder (gün kaydı yoksa oluşturur). */
export async function setShareTime(db: SQLiteDatabase, dayId: string, occStart: string, occEnd: string, time: string | null): Promise<void> {
  await db.runAsync(
    `INSERT INTO pool_days (day_id, occ_start, occ_end, status, share_time) VALUES (?, ?, ?, 'pending', ?)
     ON CONFLICT(day_id, occ_start) DO UPDATE SET share_time = excluded.share_time`,
    dayId,
    occStart,
    occEnd,
    time,
  );
}

export async function setPoolDayStatus(db: SQLiteDatabase, day: PoolDay): Promise<void> {
  await db.runAsync(
    `INSERT INTO pool_days (day_id, occ_start, occ_end, status, avoid_provider, image_note, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(day_id, occ_start) DO UPDATE SET status = excluded.status, occ_end = excluded.occ_end, avoid_provider = excluded.avoid_provider,
       image_note = excluded.image_note, updated_at = excluded.updated_at`,
    day.dayId,
    day.occStart,
    day.occEnd,
    day.status,
    day.avoidProvider ?? null,
    day.imageNote ?? null,
  );
}

/** Gün kaydı yoksa "pending" olarak oluşturur (dışarıdan eklenen görsellerin temizliği için). */
export async function ensurePoolDay(db: SQLiteDatabase, dayId: string, occStart: string, occEnd: string): Promise<void> {
  await db.runAsync('INSERT OR IGNORE INTO pool_days (day_id, occ_start, occ_end, status) VALUES (?, ?, ?, ?)', dayId, occStart, occEnd, 'pending');
}

/** Tarihi geçmiş ve seçilmemiş görselleri temizler; silinecek dosya adlarını döndürür. */
export async function purgePast(db: SQLiteDatabase, today: string): Promise<string[]> {
  const old = await db.getAllAsync<{ file_name: string; thumb_file: string | null }>(
    `SELECT i.file_name, i.thumb_file FROM pool_items i JOIN pool_days d ON d.day_id = i.day_id AND d.occ_start = i.occ_start
     WHERE d.occ_end < ? AND i.selected = 0`,
    today,
  );
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM pool_items WHERE selected = 0 AND EXISTS (SELECT 1 FROM pool_days d WHERE d.day_id = pool_items.day_id AND d.occ_start = pool_items.occ_start AND d.occ_end < ?)`,
      today,
    );
    await db.runAsync(
      `DELETE FROM pool_days WHERE occ_end < ? AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = pool_days.day_id AND i.occ_start = pool_days.occ_start)`,
      today,
    );
  });
  return old.flatMap((r) => (r.thumb_file ? [r.file_name, r.thumb_file] : [r.file_name]));
}
