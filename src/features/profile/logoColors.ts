import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { extractPalette, type LogoPalette } from '@/lib/brandColors';
import { mediaUri } from '@/lib/media';
import { base64ToBytes, decodePng } from '@/lib/png';

/** Logoyu küçültüp baskın renklerini çıkarır (internet gerekmez, telefonda yapılır). */
export async function logoPalette(logoFile: string): Promise<LogoPalette> {
  const ctx = ImageManipulator.manipulate(mediaUri(logoFile));
  ctx.resize({ width: 64 });
  const ref = await ctx.renderAsync();
  const res = await ref.saveAsync({ format: SaveFormat.PNG, base64: true });
  if (!res.base64) throw new Error('Logo okunamadı');
  return extractPalette(decodePng(base64ToBytes(res.base64)));
}
