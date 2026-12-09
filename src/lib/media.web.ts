import * as ImagePicker from 'expo-image-picker';
import { serverFetch } from './web/server';

/**
 * Web sürümü: görseller ve videolar sunucuda (D1) saklanır, `/api/media/<ad>` adresinden yalnızca
 * oturum açıkken okunur. Veri tabanında telefondaki gibi yalnızca dosya adı tutulur.
 */

export function mediaUri(fileName: string): string {
  if (/^(https?:|data:|blob:)/.test(fileName)) return fileName;
  return `/api/media/${encodeURIComponent(fileName)}`;
}

function extensionOf(uri: string, fallback = 'jpg'): string {
  const clean = uri.split('?')[0];
  const ext = clean.includes('.') ? clean.slice(clean.lastIndexOf('.') + 1).toLowerCase() : '';
  return /^[a-z0-9]{2,5}$/.test(ext) ? ext : fallback;
}

const EXT_BY_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };

function uniqueId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function upload(name: string, data: Blob): Promise<string> {
  const res = await serverFetch(`/api/media/${encodeURIComponent(name)}`, { method: 'PUT', body: data, headers: { 'Content-Type': data.type || 'application/octet-stream' } });
  if (!res.ok) {
    const e = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(e?.error ?? 'Dosya sunucuya kaydedilemedi');
  }
  return name;
}

async function blobOf(uri: string): Promise<Blob> {
  const res = await fetch(uri);
  if (!res.ok) throw new Error('Dosya okunamadı');
  return res.blob();
}

function extFor(asset: { uri: string; fileName?: string | null; mimeType?: string | null }, blob: Blob, fallback: string): string {
  return EXT_BY_MIME[asset.mimeType ?? ''] ?? EXT_BY_MIME[blob.type] ?? extensionOf(asset.fileName ?? '', fallback);
}

async function importAsset(asset: ImagePicker.ImagePickerAsset, prefix: string): Promise<string> {
  const blob = await blobOf(asset.uri);
  const fallback = asset.type === 'video' ? 'mp4' : 'jpg';
  return upload(`${prefix}-${uniqueId()}.${extFor(asset, blob, fallback)}`, blob);
}

export type PickResult = { status: 'ok'; fileNames: string[] } | { status: 'cancelled' } | { status: 'denied' };

export async function pickLogo(): Promise<PickResult> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  return { status: 'ok', fileNames: [await importAsset(res.assets[0], 'logo')] };
}

export async function pickAlbumPhotos(): Promise<PickResult> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: true, selectionLimit: 30 });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  const names: string[] = [];
  for (const asset of res.assets) names.push(await importAsset(asset, 'photo'));
  return { status: 'ok', fileNames: names };
}

export async function pickExternalImage(): Promise<PickResult> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  return { status: 'ok', fileNames: [await importAsset(res.assets[0], 'ext')] };
}

export async function saveBase64Image(data: string, mimeType: string, prefix: string): Promise<string> {
  const blob = await blobOf(`data:${mimeType};base64,${data}`);
  return upload(`${prefix}-${uniqueId()}.${EXT_BY_MIME[mimeType] ?? 'jpg'}`, blob);
}

export async function downloadImage(url: string, prefix: string, headers?: Record<string, string>): Promise<string> {
  const res = await fetch(url, headers ? { headers } : undefined);
  if (!res.ok) throw new Error(`Görsel indirilemedi (${res.status})`);
  const blob = await res.blob();
  const ext = EXT_BY_MIME[blob.type.split(';')[0]] ?? /\.(jpe?g|png|webp)$/i.exec(url.split('?')[0])?.[1]?.toLowerCase().replace('jpeg', 'jpg') ?? 'jpg';
  return upload(`${prefix}-${uniqueId()}.${ext}`, blob);
}

/** Bir adresteki dosyayı (ör. üretilen video) belirtilen adla kaydeder. */
export async function downloadToMedia(url: string, name: string): Promise<string> {
  return upload(name, await blobOf(url));
}

/** Web'de yerel modül olmadığı için yalnızca ad üretilir. */
export function newMediaFile(prefix: string, ext: string): { name: string; uri: string } {
  const name = `${prefix}-${uniqueId()}.${ext}`;
  return { name, uri: mediaUri(name) };
}

/** Geçici bir dosyayı (ör. ekran yakalama: data/blob adresi) kaydeder. */
export async function importFile(uri: string, prefix: string, ext = 'jpg'): Promise<string> {
  return upload(`${prefix}-${uniqueId()}.${ext}`, await blobOf(uri));
}

export async function readMediaBytes(fileName: string): Promise<Uint8Array> {
  return new Uint8Array(await (await blobOf(mediaUri(fileName))).arrayBuffer());
}

export async function mediaBlob(fileName: string): Promise<Blob> {
  return blobOf(mediaUri(fileName));
}

export function deleteMedia(fileName: string | string[] | null | undefined): void {
  if (Array.isArray(fileName)) {
    fileName.forEach((f) => deleteMedia(f));
    return;
  }
  if (!fileName || /^(https?:|data:|blob:)/.test(fileName)) return;
  serverFetch(`/api/media/${encodeURIComponent(fileName)}`, { method: 'DELETE' }).catch(() => {});
}

export type VideoPickResult = { status: 'ok'; fileName: string; durationMs: number | null } | { status: 'cancelled' } | { status: 'denied' };

export async function pickVideo(prefix: string): Promise<VideoPickResult> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'] });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  const a = res.assets[0];
  return { status: 'ok', fileName: await importAsset(a, prefix), durationMs: a.duration ?? null };
}

/** Videonun 1. saniyesinden küçük resim (tarayıcıda video + tuval). */
export async function makeVideoThumb(fileName: string): Promise<string | null> {
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = mediaUri(fileName);
    await new Promise<void>((ok, fail) => {
      video.onloadeddata = () => ok();
      video.onerror = () => fail(new Error('video açılamadı'));
    });
    video.currentTime = Math.min(1, (video.duration || 2) / 2);
    await new Promise<void>((ok) => (video.onseeked = () => ok()));
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.8));
    if (!blob) return null;
    return upload(`thumb-${uniqueId()}.jpg`, blob);
  } catch {
    return null;
  }
}

export function isVideoFile(fileName: string): boolean {
  return /\.(mp4|mov|m4v)$/i.test(fileName);
}

/** Web'de "Fotoğraflar'a kaydet" yerine dosyalar bilgisayara indirilir. */
export async function saveToPhotos(fileNames: string[]): Promise<'ok' | 'denied'> {
  for (const f of fileNames) {
    const url = URL.createObjectURL(await mediaBlob(f));
    const a = document.createElement('a');
    a.href = url;
    a.download = f;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return 'ok';
}

export type MediaPickResult =
  | { status: 'ok'; files: { fileName: string; kind: 'image' | 'video' }[] }
  | { status: 'cancelled' }
  | { status: 'denied' };

export async function pickGalleryMedia(): Promise<MediaPickResult> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: 30 });
  if (res.canceled || res.assets.length === 0) return { status: 'cancelled' };
  const files: { fileName: string; kind: 'image' | 'video' }[] = [];
  for (const a of res.assets) {
    const kind = a.type === 'video' ? 'video' : 'image';
    files.push({ fileName: await importAsset(a, kind === 'video' ? 'galvid' : 'gal'), kind });
  }
  return { status: 'ok', files };
}

/** Web'de yerel medya yok (hepsi sunucuda). */
export function listLocalMedia(): string[] {
  return [];
}
