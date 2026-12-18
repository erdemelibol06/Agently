import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

/**
 * Seçilen görseller uygulamanın kendi belge klasörüne kopyalanır.
 * Veri tabanında yalnızca dosya adı tutulur; tam yol her açılışta yeniden
 * hesaplanır (iOS uygulama klasörünün yolu güncellemelerde değişebilir).
 */
const MEDIA_DIR = 'media';

function mediaDirectory(): Directory {
  const dir = new Directory(Paths.document, MEDIA_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function mediaUri(fileName: string): string {
  return new File(Paths.document, MEDIA_DIR, fileName).uri;
}

function extensionOf(uri: string, fallback = 'jpg'): string {
  const clean = uri.split('?')[0];
  const ext = clean.includes('.') ? clean.slice(clean.lastIndexOf('.') + 1).toLowerCase() : '';
  return /^[a-z0-9]{2,5}$/.test(ext) ? ext : fallback;
}

function uniqueId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function importAsset(asset: ImagePicker.ImagePickerAsset, prefix: string): Promise<string> {
  const dir = mediaDirectory();
  const name = `${prefix}-${uniqueId()}.${extensionOf(asset.fileName ?? asset.uri)}`;
  const source = new File(asset.uri);
  await source.copy(new File(dir, name));
  return name;
}

export type PickResult = { status: 'ok'; fileNames: string[] } | { status: 'cancelled' } | { status: 'denied' };

async function ensurePermission(): Promise<boolean> {
  const current = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted) return true;
  const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
  return req.granted;
}

export async function pickLogo(): Promise<PickResult> {
  if (!(await ensurePermission())) return { status: 'denied' };
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  return { status: 'ok', fileNames: [await importAsset(res.assets[0], 'logo')] };
}

export async function pickAlbumPhotos(): Promise<PickResult> {
  if (!(await ensurePermission())) return { status: 'denied' };
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.85,
    allowsMultipleSelection: true,
    selectionLimit: 30,
  });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  const names: string[] = [];
  for (const asset of res.assets) names.push(await importAsset(asset, 'photo'));
  return { status: 'ok', fileNames: names };
}

/** Dışarıda (ChatGPT, Gemini, Copilot…) üretilip galeriye kaydedilen tek bir görseli içe aktarır. */
export async function pickExternalImage(): Promise<PickResult> {
  if (!(await ensurePermission())) return { status: 'denied' };
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsEditing: true, aspect: [4, 5] });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  return { status: 'ok', fileNames: [await importAsset(res.assets[0], 'ext')] };
}

const EXT_BY_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Yapay zekânın base64 olarak döndürdüğü görseli kaydeder; dosya adını döndürür. */
export async function saveBase64Image(data: string, mimeType: string, prefix: string): Promise<string> {
  const name = `${prefix}-${uniqueId()}.${EXT_BY_MIME[mimeType] ?? 'jpg'}`;
  const file = new File(mediaDirectory(), name);
  file.create({ overwrite: true });
  await file.write(data, { encoding: 'base64' });
  return name;
}

/** Bir adresteki görseli indirip kaydeder; dosya adını döndürür. */
export async function downloadImage(url: string, prefix: string, headers?: Record<string, string>): Promise<string> {
  const path = url.split('?')[0];
  const ext = /\.(jpe?g|png|webp)$/i.exec(path)?.[1]?.toLowerCase() ?? 'jpg';
  const dest = new File(mediaDirectory(), `${prefix}-${uniqueId()}.${ext}`);
  const result = await File.downloadFileAsync(url, dest, headers ? { headers } : undefined);
  return result.name;
}

/** Medya klasöründe yeni (boş) bir dosya adı ve adresi; yerel modüllerin çıktısı için. */
export function newMediaFile(prefix: string, ext: string): { name: string; uri: string } {
  const name = `${prefix}-${uniqueId()}.${ext}`;
  return { name, uri: new File(mediaDirectory(), name).uri };
}

/** Geçici bir dosyayı (ör. ekran yakalama) medya klasörüne kopyalar; dosya adını döndürür. */
export async function importFile(uri: string, prefix: string, ext = 'jpg'): Promise<string> {
  const name = `${prefix}-${uniqueId()}.${ext}`;
  await new File(uri).copy(new File(mediaDirectory(), name));
  return name;
}

export function deleteMedia(fileName: string | string[] | null | undefined): void {
  if (Array.isArray(fileName)) {
    fileName.forEach((f) => deleteMedia(f));
    return;
  }
  if (!fileName) return;
  try {
    const f = new File(Paths.document, MEDIA_DIR, fileName);
    if (f.exists) f.delete();
  } catch {
    // Dosya zaten yoksa sorun değil.
  }
}

export type VideoPickResult = { status: 'ok'; fileName: string; durationMs: number | null } | { status: 'cancelled' } | { status: 'denied' };

/** Galeriden tek video seçer ve uygulama klasörüne kopyalar. */
export async function pickVideo(prefix: string): Promise<VideoPickResult> {
  if (!(await ensurePermission())) return { status: 'denied' };
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: false, videoMaxDuration: 600 });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  const a = res.assets[0];
  return { status: 'ok', fileName: await importAsset(a, prefix), durationMs: a.duration ?? null };
}

/** Videonun ilk saniyesinden küçük resim çıkarır ve kaydeder; başarısızsa null. */
export async function makeVideoThumb(fileName: string, atSec = 1): Promise<string | null> {
  try {
    const VideoThumbnails = await import('expo-video-thumbnails');
    const r = await VideoThumbnails.getThumbnailAsync(mediaUri(fileName), { time: Math.round(atSec * 1000), quality: 0.8 });
    return await importFile(r.uri, 'thumb', 'jpg');
  } catch {
    return null;
  }
}

export function isVideoFile(fileName: string): boolean {
  return /\.(mp4|mov|m4v)$/i.test(fileName);
}

/** Uygulama klasöründeki dosyayı Fotoğraflar'a kaydeder (yalnızca yazma izni istenir). */
export async function saveToPhotos(fileNames: string[]): Promise<'ok' | 'denied'> {
  const MediaLibrary = await import('expo-media-library/legacy');
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (!perm.granted) return 'denied';
  for (const f of fileNames) await MediaLibrary.saveToLibraryAsync(mediaUri(f));
  return 'ok';
}

export type MediaPickResult =
  | { status: 'ok'; files: { fileName: string; kind: 'image' | 'video' }[] }
  | { status: 'cancelled' }
  | { status: 'denied' };

/** Galeri için: Fotoğraflar'dan birden fazla görsel ve video seçip uygulama klasörüne kopyalar. */
export async function pickGalleryMedia(): Promise<MediaPickResult> {
  if (!(await ensurePermission())) return { status: 'denied' };
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    quality: 0.9,
    allowsMultipleSelection: true,
    selectionLimit: 30,
    videoMaxDuration: 600,
  });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  const files: { fileName: string; kind: 'image' | 'video' }[] = [];
  for (const a of res.assets) {
    const kind = a.type === 'video' ? 'video' : 'image';
    files.push({ fileName: await importAsset(a, kind === 'video' ? 'galvid' : 'gal'), kind });
  }
  return { status: 'ok', files };
}

/** Medya dosyasının baytları (paylaşım yüklemeleri için). */
export async function readMediaBytes(fileName: string): Promise<Uint8Array> {
  return new File(Paths.document, MEDIA_DIR, fileName).bytes();
}

/** Bir adresteki dosyayı (ör. üretilen video) belirtilen adla medya klasörüne indirir. */
export async function downloadToMedia(url: string, name: string): Promise<string> {
  await File.downloadFileAsync(url, new File(mediaDirectory(), name), { idempotent: true });
  return name;
}

/** Telefondaki medya dosyalarının adları (eşitleme için). */
export function listLocalMedia(): string[] {
  const dir = new Directory(Paths.document, MEDIA_DIR);
  if (!dir.exists) return [];
  return dir.list().filter((x): x is File => x instanceof File).map((f) => f.name);
}
