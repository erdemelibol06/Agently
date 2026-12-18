import type { SQLiteDatabase } from 'expo-sqlite';
import { hasGalleryRef, insertGalleryItem } from '@/db/galleryRepository';
import type { MediaKind } from '@/db/poolRepository';
import { serverFetch } from '@/lib/web/server';

interface InboxRow {
  name: string;
  thumb: string | null;
  kind: string;
  topic: string | null;
  provider_name: string | null;
  prompt: string | null;
  ref: string;
}

/**
 * Sunucuya dışarıdan yüklenen dosyaları (ör. toplu üretilen 3D videolar) Galeri'ye ekler. Her dosya ref ile bir kez
 * eklenir; Galeri'den silinse de geri gelmez. Dosya önce sunucuda 1 MB'lık parçalarla yeniden yazılır (hızlı oynatma).
 */
let running: Promise<number> | null = null;

export function importGalleryInbox(db: SQLiteDatabase): Promise<number> {
  running ??= importOnce(db).finally(() => (running = null));
  return running;
}

async function importOnce(db: SQLiteDatabase): Promise<number> {
  const res = await serverFetch('/api/gallery-inbox');
  if (!res.ok) return 0;
  const { items } = (await res.json()) as { items: InboxRow[] };
  let added = 0;
  for (const r of items ?? []) {
    if (await hasGalleryRef(db, r.ref)) continue;
    try {
      const got = await serverFetch(`/api/media/${encodeURIComponent(r.name)}`);
      // Okunamadıysa (404/500) dosyanın üstüne hata sayfası yazılmasın.
      const blob = got.ok ? await got.blob() : null;
      if (blob && blob.size > 0) await serverFetch(`/api/media/${encodeURIComponent(r.name)}`, { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type || 'video/mp4' } });
    } catch {
      /* yeniden yazılamasa da küçük parçalarla oynar */
    }
    const id = await insertGalleryItem(db, {
      fileName: r.name,
      thumbFile: r.thumb,
      kind: (r.kind === 'image' ? 'image' : 'video') as MediaKind,
      origin: 'generated',
      topic: r.topic,
      providerName: r.provider_name,
      prompt: r.prompt,
      ref: r.ref,
    });
    if (id !== null) added++;
  }
  return added;
}
