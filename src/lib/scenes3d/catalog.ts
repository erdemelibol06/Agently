/**
 * 3D sahneli ürünler: WEO'nun gerçekçi "gercek-*" sahneleri (gerçek araç, insan, bina modelleri ve dokular;
 * dosyalar sunucuda /deneyim/<sahne>/m/) ve her istasyonda gösterilen Türkçe açıklamalar. Kod yalnızca üretimde yüklenir.
 */
import data from './catalog.json';
import type { SceneInit } from './core';

export interface Chapter {
  title: string;
  text: string;
}

export interface Scene3d {
  scene: string;
  /** Seslendirmenin açılış cümlesi. */
  intro: string;
  chapters: Chapter[];
  outro: string;
  /** CC BY 4.0 model yazarları (Sketchfab): videoda kapanış kartında anılır. */
  credits: string[];
}

const CATALOG = data as Record<string, Scene3d>;

/** Ürünün 3D sahnesi (yoksa null). */
export function scene3dFor(productId: string | null | undefined): Scene3d | null {
  return (productId && !productId.startsWith('genel-') && CATALOG[productId]) || null;
}

/** Genel sahne (genel-ada, genel-gun, genel-sehir). */
export function generalScene(id: string): Scene3d | null {
  return (id.startsWith('genel-') && CATALOG[id]) || null;
}

/** Ürün sahneleri (anahtar ürün kimliği) ve ürüne bağlı olmayan genel sahneler (genel-*). */
export const SCENE_3D_PRODUCTS = Object.keys(CATALOG).filter((k) => !k.startsWith('genel-'));
export const GENERAL_3D_SCENES = Object.keys(CATALOG).filter((k) => k.startsWith('genel-'));

const LOADERS: Record<string, () => Promise<{ default: SceneInit }>> = {
  'gercek-kasko': () => import('./scenes/gercek-kasko'),
  'gercek-trafik': () => import('./scenes/gercek-trafik'),
  'gercek-imm': () => import('./scenes/gercek-imm'),
  'gercek-konut': () => import('./scenes/gercek-konut'),
  'gercek-dask': () => import('./scenes/gercek-dask'),
  'gercek-saglik': () => import('./scenes/gercek-saglik'),
  'gercek-ozel-saglik': () => import('./scenes/gercek-ozel-saglik'),
  'gercek-seyahat-saglik': () => import('./scenes/gercek-seyahat-saglik'),
  'gercek-isyeri': () => import('./scenes/gercek-isyeri'),
  'gercek-ferdi-kaza': () => import('./scenes/gercek-ferdi-kaza'),
  'gercek-evcil-hayvan': () => import('./scenes/gercek-evcil-hayvan'),
  'gercek-bes': () => import('./scenes/gercek-bes'),
  // Genel sahneler (bütün branşlar; ürüne bağlı değil).
  'gercek-ada': () => import('./scenes/gercek-ada'),
  'gercek-gun': () => import('./scenes/gercek-gun'),
  'gercek-sehir': () => import('./scenes/gercek-sehir'),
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

/**
 * holds: istasyon başına bekleme süreleri (n tane) ve sonda kapanış beklemesi (n + 1'inci). Verilmezse sabit HOLD /
 * END_HOLD; seslendirmeli videoda her durak kendi cümlesi bitene kadar bekler.
 */
export function journeyDuration(n: number, holds?: number[]): number {
  let t = MOVE;
  for (let i = 0; i < n; i++) t += (holds?.[i] ?? HOLD) + MOVE;
  return t + (holds?.[n] ?? END_HOLD);
}

const ease = (x: number) => x * x * (3 - 2 * x);

/**
 * t saniyesindeki istasyon konumu ve gösterilecek yazı: önce 0→1 geçiş, her bölümde bekleme (yazı görünür) ve
 * sonrakine geçiş, sonda n + 1'de kapanış cümlesiyle bekleme. caption: 1..n bölüm, n + 1 kapanış, 0 yok.
 */
export function timelineAt(t: number, n: number, holds?: number[]): { s: number; caption: number; alpha: number } {
  const fade = 0.4;
  if (t < MOVE) return { s: ease(Math.max(0, t) / MOVE), caption: 0, alpha: 0 };
  let x = t - MOVE;
  for (let i = 1; i <= n; i++) {
    const hold = holds?.[i - 1] ?? HOLD;
    if (x < hold) return { s: i, caption: i, alpha: Math.min(1, x / fade, (hold - x) / fade + 0.25) };
    x -= hold;
    if (x < MOVE) return { s: i + ease(x / MOVE), caption: 0, alpha: 0 };
    x -= MOVE;
  }
  return { s: n + 1, caption: n + 1, alpha: Math.min(1, x / fade) };
}

/** i. istasyonun (1..n; n + 1 kapanış) bekleme başlangıcı, yolculuğun başından saniye. */
export function holdStart(i: number, holds?: number[]): number {
  let t = MOVE;
  for (let k = 1; k < i; k++) t += (holds?.[k - 1] ?? HOLD) + MOVE;
  return t;
}

/** Kapanış kartındaki küçük lisans satırı (CC BY 4.0 modeller yazar adı ister). */
export function creditLine(def: Scene3d): string {
  return def.credits.length ? `3D modeller: ${def.credits.join(', ')} (Sketchfab, CC BY 4.0) · Poly Haven (CC0)` : '3D modeller: Poly Haven (CC0)';
}
