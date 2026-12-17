import type { Pixels } from '@/lib/png';

/**
 * Kullanıcı şablonu saydam değilse (ör. JPG ya da beyaz zeminli ekran görüntüsü), tasarımın dışında kalan
 * düz zemini saydam yapar; yoksa şablon fotoğrafın üstünü tamamen kapatır.
 *
 * Yalnızca tasarımın (logo, bant, yazılar) çevresindeki dikdörtgenin dışı silinir; tasarımın içindeki
 * beyaz alanlar (ör. telefon numarasının zemini) korunur. Görsel zaten saydamsa, zemin tek renk değilse ya da
 * tasarım görselin neredeyse tamamını kaplıyorsa hiçbir şey değiştirilmez. Değiştirdiyse `true` döner.
 */
export function clearPlainBackground(p: Pixels): boolean {
  const { width: w, height: h, data } = p;
  if (w < 8 || h < 8) return false;
  const total = w * h;
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) transparent++;
  if (transparent > total * 0.01) return false;

  // Zemin rengi: kenarlardan alınan örneklerin en sık görülen (yuvarlanmış) rengi.
  const counts = new Map<number, number>();
  const sample = (x: number, y: number) => {
    const o = (y * w + x) * 4;
    const key = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  const step = Math.max(1, Math.floor(Math.min(w, h) / 60));
  let samples = 0;
  for (let x = 0; x < w; x += step) {
    sample(x, 2);
    sample(x, h - 3);
    samples += 2;
  }
  for (let y = 0; y < h; y += step) {
    sample(2, y);
    sample(w - 3, y);
    samples += 2;
  }
  let bgKey = -1;
  let best = 0;
  for (const [k, n] of counts) if (n > best) [bgKey, best] = [k, n];
  if (best < samples * 0.35) return false;
  // Örnek rengin gerçek ortalaması
  let br = 0;
  let bg = 0;
  let bb = 0;
  let bn = 0;
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      const o = (y * w + x) * 4;
      const key = ((data[o] >> 4) << 8) | ((data[o + 1] >> 4) << 4) | (data[o + 2] >> 4);
      if (key !== bgKey) continue;
      br += data[o];
      bg += data[o + 1];
      bb += data[o + 2];
      bn++;
    }
  if (!bn) return false;
  br /= bn;
  bg /= bn;
  bb /= bn;
  const isBg = (o: number) => Math.abs(data[o] - br) + Math.abs(data[o + 1] - bg) + Math.abs(data[o + 2] - bb) < 60;

  const rows = new Uint32Array(h);
  const cols = new Uint32Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!isBg((y * w + x) * 4)) {
        rows[y]++;
        cols[x]++;
      }
  // İnce çerçeve çizgileri ve JPG kirliliği tasarım sayılmaz.
  const rowMin = Math.max(3, w * 0.01);
  const colMin = Math.max(3, h * 0.01);
  let top = 0;
  while (top < h && rows[top] < rowMin) top++;
  let bottom = h - 1;
  while (bottom > top && rows[bottom] < rowMin) bottom--;
  let left = 0;
  while (left < w && cols[left] < colMin) left++;
  let right = w - 1;
  while (right > left && cols[right] < colMin) right--;
  if (top >= h || left >= w) return false;
  const pad = 2;
  top = Math.max(0, top - pad);
  left = Math.max(0, left - pad);
  bottom = Math.min(h - 1, bottom + pad);
  right = Math.min(w - 1, right + pad);
  if ((bottom - top + 1) * (right - left + 1) > total * 0.85) return false;

  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (y >= top && y <= bottom && x >= left && x <= right) continue;
      data[(y * w + x) * 4 + 3] = 0;
    }
  return true;
}
