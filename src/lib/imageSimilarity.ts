import type { Pixels } from './png';

/**
 * Aynı görselin tekrarını yakalamak için küçük parmak izi: görsel 32×32'ye küçültülür (en-boy oranı yok sayılır),
 * gri tonlara çevrilir. Aynı fotoğrafın farklı boyutlu / sıkıştırmalı kopyaları neredeyse aynı parmak izini verir.
 */
export const FP_SIZE = 32;
/** Ortalama piksel farkı (0–255) bunun altında olmalı... */
export const SAME_IMAGE_DIFF = 4;
/** ...ve belirgin farklı (>32) piksellerin oranı bunun altında olmalı (aynı şablonda yalnızca yazısı farklı slaytlar ayrı kalır). */
export const SAME_IMAGE_OUTLIERS = 0.005;

export function fingerprint(p: Pixels): Uint8Array {
  const out = new Uint8Array(FP_SIZE * FP_SIZE);
  for (let y = 0; y < FP_SIZE; y++) {
    for (let x = 0; x < FP_SIZE; x++) {
      const sx = Math.min(p.width - 1, Math.floor(((x + 0.5) * p.width) / FP_SIZE));
      const sy = Math.min(p.height - 1, Math.floor(((y + 0.5) * p.height) / FP_SIZE));
      const i = (sy * p.width + sx) * 4;
      const a = p.data[i + 3] / 255;
      // Saydam alan beyaz zemin üstünde sayılır.
      const g = 0.299 * p.data[i] + 0.587 * p.data[i + 1] + 0.114 * p.data[i + 2];
      out[y * FP_SIZE + x] = Math.round(g * a + 255 * (1 - a));
    }
  }
  return out;
}

export function fingerprintDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) return 255;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** İki parmak izi aynı görsele mi ait? */
export function sameImage(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let outliers = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 32) outliers++;
  return fingerprintDiff(a, b) < SAME_IMAGE_DIFF && outliers / a.length < SAME_IMAGE_OUTLIERS;
}

/**
 * Tekrarlananları ayıklar: aynı dosya adı ya da parmak izi neredeyse aynı olanlardan ilki kalır.
 * Parmak izi alınamayan (null) öğe her zaman kalır.
 */
export function uniqueByFingerprint<T>(items: { item: T; key: string; fp: Uint8Array | null }[]): { keep: T[]; dropped: T[] } {
  const keep: { key: string; fp: Uint8Array | null }[] = [];
  const kept: T[] = [];
  const dropped: T[] = [];
  for (const it of items) {
    const dup = keep.some((k) => k.key === it.key || (k.fp && it.fp && sameImage(k.fp, it.fp)));
    if (dup) dropped.push(it.item);
    else {
      keep.push(it);
      kept.push(it.item);
    }
  }
  return { keep: kept, dropped };
}
