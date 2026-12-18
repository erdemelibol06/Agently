import type { SQLiteDatabase } from 'expo-sqlite';
import type { GalleryItem } from '@/db/galleryRepository';

/** Uygulamada (iPhone/Android) Galeri'de ses ekleme yok; web sürümünde yapılır. */
export const canAddVoice = (_item: Pick<GalleryItem, 'kind'>): boolean => false;

export async function addVoiceToGalleryVideo(_db: SQLiteDatabase, _item: GalleryItem, _onStatus: (s: string) => void): Promise<{ id: number | null; note: string | null }> {
  throw new Error('Ses ekleme web sürümünde yapılır.');
}
