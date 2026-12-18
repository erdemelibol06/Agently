/**
 * 3D sahneli ürünler: WEO "sinema" sahneleri (kodla çizilen Three.js dünyaları; model ya da fotoğraf dosyası yok)
 * ve her istasyonda gösterilen Türkçe açıklamalar. Sahne kodu yalnızca video üretilirken yüklenir.
 */
import data from './catalog.json';
import type { SceneInit } from './core';

export interface Chapter {
  title: string;
  text: string;
}

export interface Scene3d {
  scene: string;
  chapters: Chapter[];
  outro: string;
}

const CATALOG = data as Record<string, Scene3d>;

/** Ürünün 3D sahnesi (yoksa null). */
export function scene3dFor(productId: string | null | undefined): Scene3d | null {
  return (productId && CATALOG[productId]) || null;
}

export const SCENE_3D_PRODUCTS = Object.keys(CATALOG);

const LOADERS: Record<string, () => Promise<{ default: SceneInit }>> = {
  kasko: () => import('./scenes/kasko'),
  trafik: () => import('./scenes/trafik'),
  imm: () => import('./scenes/imm'),
  konut: () => import('./scenes/konut'),
  dask: () => import('./scenes/dask'),
  saglik: () => import('./scenes/saglik'),
  'ozel-saglik': () => import('./scenes/ozel-saglik'),
  'seyahat-saglik': () => import('./scenes/seyahat-saglik'),
  isyeri: () => import('./scenes/isyeri'),
  'ferdi-kaza': () => import('./scenes/ferdi-kaza'),
  'evcil-hayvan': () => import('./scenes/evcil-hayvan'),
  bes: () => import('./scenes/bes'),
};

export async function loadScene(scene: string): Promise<SceneInit> {
  const l = LOADERS[scene];
  if (!l) throw new Error('3D sahne bulunamadı');
  return (await l()).default;
}

/* ---------- Zaman çizelgesi (saf; testli) ---------- */

/** Bir istasyondan ötekine geçiş ve istasyonda bekleme süreleri (saniye). */
// Geçişler kısa: dikey kadrajda kamera yolu yer yer bir yapının içinden geçiyor (kısa karartı).
export const MOVE = 1.3;
export const HOLD = 2.8;
export const END_HOLD = 2;

export function journeyDuration(n: number): number {
  return MOVE + n * (HOLD + MOVE) + END_HOLD;
}

const ease = (x: number) => x * x * (3 - 2 * x);

/**
 * t saniyesindeki istasyon konumu ve gösterilecek yazı: önce 0→1 geçiş, her bölümde bekleme (yazı görünür) ve
 * sonrakine geçiş, sonda n + 1'de kapanış cümlesiyle bekleme. caption: 1..n bölüm, n + 1 kapanış, 0 yok.
 */
export function timelineAt(t: number, n: number): { s: number; caption: number; alpha: number } {
  const fade = 0.4;
  if (t < MOVE) return { s: ease(Math.max(0, t) / MOVE), caption: 0, alpha: 0 };
  let x = t - MOVE;
  for (let i = 1; i <= n; i++) {
    if (x < HOLD) return { s: i, caption: i, alpha: Math.min(1, x / fade, (HOLD - x) / fade + 0.25) };
    x -= HOLD;
    if (x < MOVE) return { s: i + ease(x / MOVE), caption: 0, alpha: 0 };
    x -= MOVE;
  }
  return { s: n + 1, caption: n + 1, alpha: Math.min(1, x / fade) };
}
