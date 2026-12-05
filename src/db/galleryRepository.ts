import type { SQLiteDatabase } from 'expo-sqlite';
import type { MediaKind } from './poolRepository';

/**
 * Galeri: yüklenen (dışarıdan eklenen) ve üretilen (yapay zekâ / stok) görseller ile videolar.
 * Havuz'daki dosyalar paylaşım sonrası silindiği için galeri kendi kopyasını tutar.
 * Yalnızca dosya adı, konu ve kaynak bilgisi saklanır; kişisel veri yoktur.
 */

export type GalleryOrigin = 'uploaded' | 'generated';
export type GalleryFilter = 'all' | GalleryOrigin;

export interface GalleryItem {
  id: number;
  fileName: string;
  thumbFile: string | null;
  kind: MediaKind;
  origin: GalleryOrigin;
  /** Görselin ilk hazırlandığı konu (ör. "Kasko Sigortası · Kasko neleri kapsar?"). */
  topic: string | null;
  providerName: string | null;
  author: string | null;
  sourceUrl: string | null;
  /** Görsel denetiminde konuya uymadıysa gerekçesi. */
  note: string | null;
  /** Üretimde kullanılan istem ya da stok araması. */
  prompt: string | null;
  createdAt: string;
}

interface Row {
  id: number;
  file_name: string;
  thumb_file: string | null;
  kind: string;
  origin: string;
  topic: string | null;
  provider_name: string | null;
  author: string | null;
  source_url: string | null;
  note: string | null;
  prompt: string | null;
  created_at: string;
}

const toItem = (r: Row): GalleryItem => ({
  id: r.id,
  fileName: r.file_name,
  thumbFile: r.thumb_file,
  kind: r.kind === 'video' ? 'video' : 'image',
  origin: r.origin === 'uploaded' ? 'uploaded' : 'generated',
  topic: r.topic,
  providerName: r.provider_name,
  author: r.author,
  sourceUrl: r.source_url,
  note: r.note,
  prompt: r.prompt ?? null,
  createdAt: r.created_at,
});

export async function getGalleryItems(db: SQLiteDatabase, filter: GalleryFilter = 'all'): Promise<GalleryItem[]> {
  const rows =
    filter === 'all'
      ? await db.getAllAsync<Row>('SELECT * FROM gallery ORDER BY id DESC')
      : await db.getAllAsync<Row>('SELECT * FROM gallery WHERE origin = ? ORDER BY id DESC', filter);
  return rows.map(toItem);
}

export async function getGalleryItem(db: SQLiteDatabase, id: number): Promise<GalleryItem | null> {
  const r = await db.getFirstAsync<Row>('SELECT * FROM gallery WHERE id = ?', id);
  return r ? toItem(r) : null;
}

export async function hasGalleryRef(db: SQLiteDatabase, ref: string): Promise<boolean> {
  return !!(await db.getFirstAsync<{ id: number }>('SELECT id FROM gallery WHERE ref = ?', ref));
}

export type NewGalleryItem = Omit<GalleryItem, 'id' | 'createdAt' | 'note' | 'prompt' | 'author' | 'sourceUrl' | 'providerName' | 'topic' | 'thumbFile'> &
  Partial<Pick<GalleryItem, 'note' | 'prompt' | 'author' | 'sourceUrl' | 'providerName' | 'topic' | 'thumbFile'>> & { ref?: string | null };

/** Ekler; aynı ref zaten varsa eklemez ve null döndürür. */
export async function insertGalleryItem(db: SQLiteDatabase, item: NewGalleryItem): Promise<number | null> {
  const r = await db.runAsync(
    'INSERT OR IGNORE INTO gallery (file_name, thumb_file, kind, origin, topic, provider_name, author, source_url, note, prompt, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    item.fileName,
    item.thumbFile ?? null,
    item.kind,
    item.origin,
    item.topic ?? null,
    item.providerName ?? null,
    item.author ?? null,
    item.sourceUrl ?? null,
    item.note ?? null,
    item.prompt ?? null,
    item.ref ?? null,
  );
  return r.changes > 0 ? r.lastInsertRowId : null;
}

/** Siler; silinecek dosya adlarını döndürür. */
export async function deleteGalleryItem(db: SQLiteDatabase, id: number): Promise<string[]> {
  const r = await db.getFirstAsync<Row>('SELECT * FROM gallery WHERE id = ?', id);
  if (!r) return [];
  await db.runAsync('DELETE FROM gallery WHERE id = ?', id);
  return [r.file_name, r.thumb_file].filter((f): f is string => !!f);
}

/** Denetimde konuya uymadığı işaretlenen görselleri siler; dosya adlarını döndürür. */
export async function deleteRejectedGalleryItems(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<Row>('SELECT * FROM gallery WHERE note IS NOT NULL');
  await db.runAsync('DELETE FROM gallery WHERE note IS NOT NULL');
  return rows.flatMap((r) => [r.file_name, r.thumb_file].filter((f): f is string => !!f));
}
