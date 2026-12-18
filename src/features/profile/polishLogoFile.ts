import type { SQLiteDatabase } from 'expo-sqlite';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getProfile, getSetting, setSetting, updateProfile } from '@/db/repositories';
import { deleteMedia, mediaUri, saveBase64Image } from '@/lib/media';
import { base64ToBytes, bytesToBase64, decodePng, encodePng } from '@/lib/png';
import { polishLogo } from '@/lib/templates/logoPolish';

const KEY = 'logo_polished';
let running: Promise<boolean> | null = null;

/** Logo dosyasını toparlanmış PNG kopyaya çevirir; değişiklik yoksa null. */
export async function polishedLogoCopy(fileName: string): Promise<string | null> {
  const ref = await ImageManipulator.manipulate(mediaUri(fileName)).renderAsync();
  const res = await ref.saveAsync({ format: SaveFormat.PNG, base64: true });
  if (!res.base64) return null;
  const out = polishLogo(decodePng(base64ToBytes(res.base64)));
  if (!out) return null;
  return saveBase64Image(bytesToBase64(encodePng(out)), 'image/png', 'logo');
}

/**
 * Profildeki logoyu bir kez toparlar (kirli beyazlar, çerçeve dışındaki köşe beyazları, boşluk).
 * Logo değiştiyse true döner (görseller yeniden çizilsin diye).
 */
export function ensurePolishedLogo(db: SQLiteDatabase): Promise<boolean> {
  if (running) return running;
  running = (async () => {
    const p = await getProfile(db);
    if (!p.logoFile) return false;
    const done = new Set<string>(JSON.parse((await getSetting(db, KEY)) ?? '[]') as string[]);
    if (done.has(p.logoFile)) return false;
    const fresh = await polishedLogoCopy(p.logoFile).catch(() => null);
    done.add(fresh ?? p.logoFile);
    await setSetting(db, KEY, JSON.stringify([...done].slice(-20)));
    if (!fresh) return false;
    const now = await getProfile(db);
    if (now.logoFile !== p.logoFile) {
      deleteMedia(fresh);
      return false;
    }
    // Eski logo silinmez: başka bir cihaz eşitlenene kadar onu kullanabilir.
    await updateProfile(db, { logoFile: fresh });
    return true;
  })().finally(() => {
    running = null;
  });
  return running;
}
