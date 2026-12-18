import type { Pixels } from '@/lib/png';

/**
 * Logoyu toparlar: tarama/JPG kaynaklı kirli beyazları temiz beyaz yapar, logonun çerçevesinin dışında kalan
 * köşe beyazlarını saydam yapar ve çevresindeki boşluğu kırpar. Logonun kendi beyaz zemini (çerçevenin içi)
 * korunur: köşelerden ulaşılan beyaz alan görselin %20'sinden büyükse (çerçevesiz, beyaz zeminli logo) zemine
 * dokunulmaz. Değişiklik yoksa null döner.
 */
export function polishLogo(p: Pixels): Pixels | null {
  const { width: w, height: h } = p;
  if (w < 8 || h < 8) return null;
  const data = new Uint8Array(p.data);
  let changed = false;
  const nearWhite = (o: number) => {
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    return r > 222 && g > 222 && b > 222 && Math.max(r, g, b) - Math.min(r, g, b) < 18;
  };
  for (let o = 0; o < data.length; o += 4) {
    if (data[o + 3] > 0 && nearWhite(o) && (data[o] !== 255 || data[o + 1] !== 255 || data[o + 2] !== 255)) {
      data[o] = data[o + 1] = data[o + 2] = 255;
      changed = true;
    }
  }

  // Köşelerden beyaz alan doldurma.
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const i = y * w + x;
    if (seen[i]) return;
    const o = i * 4;
    if (data[o + 3] === 0 || !nearWhite(o)) return;
    seen[i] = 1;
    stack.push(i);
  };
  push(0, 0);
  push(w - 1, 0);
  push(0, h - 1);
  push(w - 1, h - 1);
  let filled = 0;
  while (stack.length) {
    const i = stack.pop()!;
    filled++;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  if (filled > 0 && filled < w * h * 0.2) {
    for (let i = 0; i < w * h; i++) if (seen[i]) data[i * 4 + 3] = 0;
    changed = true;
  }

  // Saydam kenar boşluğunu kırp.
  let top = 0;
  let bottom = h - 1;
  let left = 0;
  let right = w - 1;
  const rowEmpty = (y: number) => {
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 8) return false;
    return true;
  };
  const colEmpty = (x: number) => {
    for (let y = top; y <= bottom; y++) if (data[(y * w + x) * 4 + 3] > 8) return false;
    return true;
  };
  while (top < bottom && rowEmpty(top)) top++;
  while (bottom > top && rowEmpty(bottom)) bottom--;
  while (left < right && colEmpty(left)) left++;
  while (right > left && colEmpty(right)) right--;
  if (!changed && top === 0 && left === 0 && bottom === h - 1 && right === w - 1) return null;
  const cw = right - left + 1;
  const ch = bottom - top + 1;
  const out = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) out.set(data.subarray(((top + y) * w + left) * 4, ((top + y) * w + left + cw) * 4), y * cw * 4);
  return { width: cw, height: ch, data: out };
}
