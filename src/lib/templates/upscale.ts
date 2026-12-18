import type { Pixels } from '@/lib/png';

/**
 * Görseli 2 kat büyütür (bikübik, saydamlığa duyarlı) ve hafifçe keskinleştirir. Düşük çözünürlüklü taranmış
 * şablonların yazı ve logo kenarları büyütülünce bulanıklaşmasın diye kullanılır.
 */
export function upscale2x(p: Pixels): Pixels {
  const { width: w, height: h, data } = p;
  const W = w * 2;
  const H = h * 2;
  // Saydam piksellerin rengi kenarlara sızmasın: önce rengi alfa ile çarp.
  const pre = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255;
    pre[i * 4] = data[i * 4] * a;
    pre[i * 4 + 1] = data[i * 4 + 1] * a;
    pre[i * 4 + 2] = data[i * 4 + 2] * a;
    pre[i * 4 + 3] = data[i * 4 + 3];
  }
  const cub = (t: number) => {
    const x = Math.abs(t);
    if (x <= 1) return 1.5 * x * x * x - 2.5 * x * x + 1;
    if (x < 2) return -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2;
    return 0;
  };
  const out = new Float32Array(W * H * 4);
  for (let Y = 0; Y < H; Y++) {
    const sy = (Y + 0.5) / 2 - 0.5;
    const y0 = Math.floor(sy);
    const fy = sy - y0;
    const wy = [cub(fy + 1), cub(fy), cub(1 - fy), cub(2 - fy)];
    for (let X = 0; X < W; X++) {
      const sx = (X + 0.5) / 2 - 0.5;
      const x0 = Math.floor(sx);
      const fx = sx - x0;
      const wx = [cub(fx + 1), cub(fx), cub(1 - fx), cub(2 - fx)];
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let j = 0; j < 4; j++) {
        const yy = Math.min(h - 1, Math.max(0, y0 - 1 + j));
        for (let i = 0; i < 4; i++) {
          const xx = Math.min(w - 1, Math.max(0, x0 - 1 + i));
          const k = wx[i] * wy[j];
          const o = (yy * w + xx) * 4;
          r += pre[o] * k;
          g += pre[o + 1] * k;
          b += pre[o + 2] * k;
          a += pre[o + 3] * k;
        }
      }
      const o = (Y * W + X) * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = a;
    }
  }
  // Keskinleştirme (unsharp mask, 3x3 bulanıklığa göre), sonra alfa ile çarpılmış renk geri çevrilir.
  const res = new Uint8Array(W * H * 4);
  const AMOUNT = 0.6;
  const v = [0, 0, 0, 0];
  for (let Y = 0; Y < H; Y++)
    for (let X = 0; X < W; X++) {
      const o = (Y * W + X) * 4;
      for (let c = 0; c < 4; c++) {
        let s9 = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(H - 1, Math.max(0, Y + dy));
          for (let dx = -1; dx <= 1; dx++) s9 += out[(yy * W + Math.min(W - 1, Math.max(0, X + dx))) * 4 + c];
        }
        v[c] = out[o + c] + AMOUNT * (out[o + c] - s9 / 9);
      }
      const a = clamp(v[3]);
      res[o + 3] = a;
      for (let c = 0; c < 3; c++) res[o + c] = a > 0 ? clamp((v[c] * 255) / a) : 0;
    }
  return { width: W, height: H, data: res };
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
