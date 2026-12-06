/**
 * Logodan marka renkleri (saf mantık): beyaz/siyaha yakın, gri ve saydam pikseller atılır,
 * kalan renkler gruplanıp en baskın olanlar seçilir.
 */
import type { Pixels } from './png';

type RGB = [number, number, number];

export function toHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function hsl([r, g, b]: RGB): { h: number; s: number; l: number } {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

/** Göreli parlaklık (WCAG). */
export function luminance([r, g, b]: RGB): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Beyaz yazıyla okunabilir mi (kontrast ≥ 3)? Şablonlarda ana renk zemin olarak kullanılır. */
export function readableOnWhiteText(hex: string): boolean {
  return 1.05 / (luminance(hexToRgb(hex)) + 0.05) >= 3;
}

/** Rengi beyaz yazının okunacağı kadar koyulaştırır. */
export function darkenForText(hex: string): string {
  let c = hexToRgb(hex);
  for (let i = 0; i < 20 && !readableOnWhiteText(toHex(c)); i++) c = c.map((v) => v * 0.88) as RGB;
  return toHex(c);
}

function distance(a: RGB, b: RGB): number {
  // Göze daha yakın ağırlıklı uzaklık.
  const rm = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

export interface LogoPalette {
  /** Baskın renkler (en çok kullanılandan aza), en fazla 4. */
  colors: string[];
  /** Önerilen ana renk (beyaz yazıyla okunur) ve ikincil renk. */
  primary: string | null;
  secondary: string | null;
}

export function extractPalette(px: Pixels): LogoPalette {
  const buckets = new Map<string, { sum: RGB; n: number }>();
  let neutralDark: { sum: RGB; n: number } = { sum: [0, 0, 0], n: 0 };
  for (let i = 0; i < px.data.length; i += 4) {
    const a = px.data[i + 3];
    if (a < 128) continue;
    const c: RGB = [px.data[i], px.data[i + 1], px.data[i + 2]];
    const { s, l } = hsl(c);
    if (l > 0.93) continue; // beyaz zemin
    if (s < 0.18 || l < 0.08) {
      // Gri/siyah: logo tamamen koyu renkse ana renk olarak kullanılabilir.
      if (l < 0.45) neutralDark = { sum: [neutralDark.sum[0] + c[0], neutralDark.sum[1] + c[1], neutralDark.sum[2] + c[2]], n: neutralDark.n + 1 };
      continue;
    }
    const key = c.map((v) => v >> 5).join(',');
    const b = buckets.get(key) ?? { sum: [0, 0, 0] as RGB, n: 0 };
    b.sum = [b.sum[0] + c[0], b.sum[1] + c[1], b.sum[2] + c[2]];
    b.n++;
    buckets.set(key, b);
  }
  const groups = [...buckets.values()].map((b) => ({ c: b.sum.map((v) => v / b.n) as RGB, n: b.n })).sort((a, b) => b.n - a.n);
  // Birbirine çok yakın renkleri birleştir.
  const merged: { c: RGB; n: number }[] = [];
  for (const g of groups) {
    const near = merged.find((m) => distance(m.c, g.c) < 90);
    if (near) {
      const n = near.n + g.n;
      near.c = near.c.map((v, i) => (v * near.n + g.c[i] * g.n) / n) as RGB;
      near.n = n;
    } else merged.push({ ...g });
  }
  merged.sort((a, b) => b.n - a.n);
  const total = merged.reduce((n, m) => n + m.n, 0);
  const significant = merged.filter((m) => m.n >= Math.max(2, total * 0.04)).slice(0, 4);
  const colors = significant.map((m) => toHex(m.c));
  const dark = neutralDark.n > 0 ? toHex(neutralDark.sum.map((v) => v / neutralDark.n) as RGB) : null;
  if (colors.length === 0) return { colors: dark ? [dark] : [], primary: dark ? darkenForText(dark) : null, secondary: null };
  const primary = darkenForText(colors[0]);
  const secondary = colors[1] ?? (dark && dark !== primary ? dark : null);
  return { colors, primary, secondary };
}
