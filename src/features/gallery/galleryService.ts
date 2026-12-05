import type { SQLiteDatabase } from 'expo-sqlite';
import {
  deleteGalleryItem,
  getGalleryItem,
  hasGalleryRef,
  insertGalleryItem,
  type GalleryOrigin,
} from '@/db/galleryRepository';
import { addPoolItem, ensurePoolDay, getAllPoolItems, markChecked, type MediaKind } from '@/db/poolRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { findOccurrence } from '@/features/calendar/occurrences';
import type { Occurrence } from '@/lib/calendar/engine';
import { deleteMedia, importFile, mediaUri } from '@/lib/media';

/**
 * Galeri: yüklenen ve üretilen her görsel/video burada kalıcı bir kopya olarak durur.
 * Havuz'daki dosya paylaşım, yenileme ya da tarih geçince silinse de galerideki kopya kalır;
 * böylece aynı görsel başka bir konuda yeniden üretmeden (ve ücret ödemeden) kullanılabilir.
 */

function extOf(fileName: string, fallback = 'jpg'): string {
  const i = fileName.lastIndexOf('.');
  return i >= 0 ? fileName.slice(i + 1).toLowerCase() : fallback;
}

/** Dosyanın galeriye ait yeni bir kopyasını oluşturur. */
async function copyMedia(fileName: string, prefix: string): Promise<string> {
  return importFile(mediaUri(fileName), prefix, extOf(fileName));
}

export interface SaveInput {
  fileName: string;
  kind?: MediaKind;
  thumbFile?: string | null;
  origin: GalleryOrigin;
  topic?: string | null;
  providerName?: string | null;
  author?: string | null;
  sourceUrl?: string | null;
  /** Görsel denetiminde konuya uymadıysa gerekçe. */
  note?: string | null;
  /** Üretimde kullanılan istem ya da stok araması. */
  prompt?: string | null;
  /** Aynı kaynağın iki kez kaydedilmemesi için (ör. "pool:12"). */
  ref?: string | null;
}

/** Görseli galeriye kopyalayarak kaydeder. Hata olursa sessizce geçer (asıl işi durdurmaz). */
export async function saveToGallery(db: SQLiteDatabase, input: SaveInput): Promise<number | null> {
  try {
    if (input.ref && (await hasGalleryRef(db, input.ref))) return null;
    const fileName = await copyMedia(input.fileName, 'gal');
    const thumbFile = input.thumbFile ? await copyMedia(input.thumbFile, 'galthumb').catch(() => null) : null;
    const id = await insertGalleryItem(db, {
      fileName,
      thumbFile,
      kind: input.kind ?? 'image',
      origin: input.origin,
      topic: input.topic ?? null,
      providerName: input.providerName ?? null,
      author: input.author ?? null,
      sourceUrl: input.sourceUrl ?? null,
      note: input.note ?? null,
      prompt: input.prompt ?? null,
      ref: input.ref ?? null,
    });
    if (id === null) deleteMedia([fileName, thumbFile].filter((f): f is string => !!f));
    return id;
  } catch {
    return null;
  }
}

/** Uygulamaya doğrudan galeriye yüklenen dosyalar (kopyalanmaz; dosya zaten yeni içe aktarıldı). */
export async function addUploadsToGallery(db: SQLiteDatabase, files: { fileName: string; kind: MediaKind; thumbFile: string | null }[]): Promise<void> {
  for (const f of files) {
    await insertGalleryItem(db, { fileName: f.fileName, thumbFile: f.thumbFile, kind: f.kind, origin: 'uploaded' });
  }
}

const BACKFILL_KEY = 'gallery_backfill_v1';

/** Galeri eklenmeden önce Havuz'da olan görselleri bir kez galeriye aktarır. */
export async function backfillGallery(db: SQLiteDatabase): Promise<void> {
  if ((await getSetting(db, BACKFILL_KEY)) === '1') return;
  const items = await getAllPoolItems(db);
  for (const i of items) {
    if (i.source === 'album' || i.source === 'gallery') continue;
    await saveToGallery(db, {
      fileName: i.fileName,
      kind: i.kind,
      thumbFile: i.thumbFile,
      origin: i.source === 'external' ? 'uploaded' : 'generated',
      topic: (await findOccurrence(db, i.dayId, i.occStart).catch(() => null))?.name ?? null,
      providerName: i.source === 'external' ? null : i.providerName,
      author: i.author,
      sourceUrl: i.sourceUrl,
      ref: `pool:${i.id}`,
    });
  }
  await setSetting(db, BACKFILL_KEY, '1');
}

/** Galerideki görseli bir güne ekler (yeni kopya ile; Havuz'da silinmesi galeriyi etkilemez). */
export async function addGalleryItemToDay(db: SQLiteDatabase, galleryId: number, o: Occurrence): Promise<boolean> {
  const g = await getGalleryItem(db, galleryId);
  if (!g) return false;
  const fileName = await copyMedia(g.fileName, g.kind === 'video' ? 'vid' : 'ext');
  const thumbFile = g.thumbFile ? await copyMedia(g.thumbFile, 'thumb').catch(() => null) : null;
  await ensurePoolDay(db, o.dayId, o.start, o.end);
  const id = await addPoolItem(db, {
    dayId: o.dayId,
    occStart: o.start,
    fileName,
    source: 'gallery',
    providerId: null,
    providerName: g.providerName,
    style: null,
    author: g.author,
    sourceUrl: null,
    kind: g.kind,
    thumbFile,
  });
  // Kullanıcının kendi seçimi: otomatik denetime girmez.
  await markChecked(db, id);
  return true;
}

export async function removeFromGallery(db: SQLiteDatabase, id: number): Promise<void> {
  deleteMedia(await deleteGalleryItem(db, id));
}
