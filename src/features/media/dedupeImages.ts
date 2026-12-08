import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { FP_SIZE, fingerprint, uniqueByFingerprint } from '@/lib/imageSimilarity';
import { mediaUri } from '@/lib/media';
import { base64ToBytes, decodePng } from '@/lib/png';

/** Görselin parmak izi (okunamazsa null). Telefonda yapılır, internet gerekmez. */
export async function imageFingerprint(file: string): Promise<Uint8Array | null> {
  try {
    const ctx = ImageManipulator.manipulate(mediaUri(file));
    ctx.resize({ width: FP_SIZE * 2, height: FP_SIZE * 2 });
    const ref = await ctx.renderAsync();
    const res = await ref.saveAsync({ format: SaveFormat.PNG, base64: true });
    return res.base64 ? fingerprint(decodePng(base64ToBytes(res.base64))) : null;
  } catch {
    return null;
  }
}

/**
 * Aynı görselin tekrarlarını ayıklar (karusel / albüm). Aynı fotoğrafın farklı boyutlu kopyası da tekrar sayılır.
 * Sıra korunur; ilk görülen kalır. Tek dosyada hiçbir şey yapmaz.
 */
export async function dedupeFiles(files: string[]): Promise<{ keep: string[]; dropped: string[] }> {
  if (files.length < 2) return { keep: [...files], dropped: [] };
  const items = [];
  for (const f of files) items.push({ item: f, key: f, fp: await imageFingerprint(f) });
  return uniqueByFingerprint(items);
}
