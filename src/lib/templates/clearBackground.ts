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

export interface TidyResult {
  pixels: Pixels;
  /** Görselin yeni en/boy oranı. */
  aspect: number;
  /** Tasarım yalnızca alt ya da üst kenarda bir bantsa önerilen yerleşim. */
  placement: 'tam' | 'alt' | 'ust';
}

/**
 * Saydam zeminli kullanıcı şablonunu toparlar: tasarımın çevresindeki boşluğu ve kenardaki ince (tarama/ekran görüntüsü
 * kaynaklı) koyu çizgileri kırpar. Tasarım görselin alt ya da üst kenarında bir bantsa bant olarak döner; bant,
 * gönderide tam genişlikte ve oranı bozulmadan çizilir. Değişecek bir şey yoksa null döner.
 */
export function tidyTemplate(p: Pixels): TidyResult | null {
  const { width: w, height: h, data } = p;
  if (w < 16 || h < 16) return null;
  const solid = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 24;
  const rows = new Uint32Array(h);
  const cols = new Uint32Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (solid(x, y)) {
        rows[y]++;
        cols[x]++;
      }
  const rowMin = Math.max(3, w * 0.02);
  const colMin = Math.max(3, h * 0.02);
  let top = 0;
  while (top < h && rows[top] < rowMin) top++;
  if (top >= h) return null;
  let bottom = h - 1;
  while (bottom > top && rows[bottom] < rowMin) bottom--;
  let left = 0;
  while (left < w && cols[left] < colMin) left++;
  let right = w - 1;
  while (right > left && cols[right] < colMin) right--;

  // Kenarda kalan 1-4 piksellik koyu çizgi (çerçeve kalıntısı): yanındaki sütun/satırdan belirgin koyuysa kırpılır.
  const lum = (x: number, y: number) => {
    const o = (y * w + x) * 4;
    return data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11;
  };
  const colLum = (x: number) => {
    let s = 0;
    let n = 0;
    for (let y = top; y <= bottom; y++) if (solid(x, y)) (s += lum(x, y)), n++;
    return n ? s / n : 255;
  };
  const rowLum = (y: number) => {
    let s = 0;
    let n = 0;
    for (let x = left; x <= right; x++) if (solid(x, y)) (s += lum(x, y)), n++;
    return n ? s / n : 255;
  };
  for (let i = 0; i < 4 && right - left > 8 && colLum(left) < colLum(left + 6) - 35; i++) left++;
  for (let i = 0; i < 4 && right - left > 8 && colLum(right) < colLum(right - 6) - 35; i++) right--;
  for (let i = 0; i < 4 && bottom - top > 8 && rowLum(top) < rowLum(top + 6) - 35; i++) top++;
  for (let i = 0; i < 4 && bottom - top > 8 && rowLum(bottom) < rowLum(bottom - 6) - 35; i++) bottom--;

  const bh = bottom - top + 1;
  // Bant: tasarım yüksekliğin %45'inden azsa ve alt/üst kenara yakınsa.
  const isBand = bh < h * 0.45;
  const nearBottom = h - 1 - bottom < h * 0.15;
  const nearTop = top < h * 0.15;
  const placement: TidyResult['placement'] = isBand && nearBottom ? 'alt' : isBand && nearTop ? 'ust' : 'tam';
  if (placement === 'tam') {
    // Tam çerçeve: yalnızca kenar çizgileri kırpılır (çerçevenin yerleşimi korunur).
    if (left === 0 && top === 0 && right === w - 1 && bottom === h - 1) return null;
    if (left > 4 || top > 4 || w - 1 - right > 4 || h - 1 - bottom > 4) return null;
  } else {
    // Bant genişliğin yarısından darsa yatayda kırpılmaz (küçük bir köşe logosu dev olmasın); büyütme en çok 1.6 kat.
    const bw = right - left + 1;
    if (bw < w * 0.5 || w / bw > 1.6) {
      left = 0;
      right = w - 1;
    }
    if (left === 0 && right === w - 1 && top === 0 && bottom === h - 1) return null;
  }
  const srcW = right - left + 1;
  const ch = bottom - top + 1;
  // Yatayda kırpılan bantta yazılar kenara yapışmasın: kırpılan yanda kenar sütunu %3 uzatılır.
  const padL = placement !== 'tam' && left > 4 ? Math.round(srcW * 0.03) : 0;
  const padR = placement !== 'tam' && right < w - 5 ? Math.round(srcW * 0.03) : 0;
  const cw = srcW + padL + padR;
  const out = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const row = (top + y) * w;
    out.set(data.subarray((row + left) * 4, (row + right + 1) * 4), (y * cw + padL) * 4);
    for (let x = 0; x < padL; x++) out.set(data.subarray((row + left) * 4, (row + left) * 4 + 4), (y * cw + x) * 4);
    for (let x = 0; x < padR; x++) out.set(data.subarray((row + right) * 4, (row + right) * 4 + 4), (y * cw + padL + srcW + x) * 4);
  }
  // Tarama/JPG kaynaklı kirli beyazlar (açık gri, hafif renkli lekeler) temiz beyaz yapılır.
  for (let o = 0; o < out.length; o += 4) {
    const r = out[o];
    const g = out[o + 1];
    const b = out[o + 2];
    if (r > 222 && g > 222 && b > 222 && Math.max(r, g, b) - Math.min(r, g, b) < 18) out[o] = out[o + 1] = out[o + 2] = 255;
  }
  return { pixels: { width: cw, height: ch, data: out }, aspect: cw / ch, placement };
}
