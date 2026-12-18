/**
 * Ürün görsel istemleri (saf mantık): bir sigorta ürününün görselleri hangi sahne tariflerinden üretiliyor?
 * İçerik > Görsel istemleri ekranında gruplar hâlinde gösterilir, eklenip çıkarılabilir.
 *  - Genel sahneler: ana sahne "Nedir?", "Kimler için?", "Bilmeniz gerekenler"de teminat sahneleriyle; diğerleri yalnızca teminat sahnesi azsa
 *  - Hasar anı sahneleri: "Hasar anında ne yapmalı?" (teminat sahneleriyle)
 *  - Teminat sahneleri: "Neleri kapsar?" konusunda sırayla
 */
import type { Product } from './products';

export const MAX_PROMPTS = 60;

export interface PromptGroups {
  general: string[];
  hasar: string[];
  coverages: { name: string; scene: string }[];
}

export const PROMPT_GROUP_INFO = {
  general: { title: 'Genel sahneler', usage: 'Ana sahne "Nedir?", "Kimler için?" ve "Bilmeniz gerekenler" konularında teminat sahneleriyle birlikte kullanılır; diğerleri yalnızca teminat sahnesi 3\'ten azsa.' },
  hasar: { title: 'Hasar anı sahneleri', usage: '"Hasar anında ne yapmalı?" konusunda kullanılır.' },
  coverages: { title: 'Teminat sahneleri', usage: '"Neleri kapsar?" konusunda sırayla, diğer konularda genel sahnelerle karışık kullanılır. Her satırda teminatın adı ve görselde ne olacağı.' },
} as const;

const stockFrom = (scene: string) => scene.trim().split(/\s+/).slice(0, 4).join(' ');

export function promptGroups(p: Product): PromptGroups {
  const v = p.visual;
  return {
    general: [v.scene, ...(v.scenes ?? []).map((s) => s.scene)].filter((s) => s.trim()),
    hasar: [...(v.hasarScene ? [v.hasarScene] : []), ...(v.hasarScenes ?? []).map((s) => s.scene)].filter((s) => s.trim()),
    coverages: (v.coverages ?? []).map((c) => ({ name: c.name, scene: c.scene })),
  };
}

/** Kaydetmeden önce eksikler (boşsa geçerli). */
export function promptProblems(g: PromptGroups): string[] {
  const out: string[] = [];
  if (!g.general.some((s) => s.trim())) out.push('En az bir genel sahne yazın.');
  g.coverages.forEach((c, i) => {
    if (c.name.trim() && !c.scene.trim()) out.push(`"${c.name.trim()}" teminatının sahnesini yazın.`);
    else if (!c.name.trim() && c.scene.trim()) out.push(`${i + 1}. teminat sahnesinin teminat adını yazın.`);
  });
  return out;
}

/** Düzenlenen grupları ürüne uygular: boş satırlar atılır, aynı sahnenin stok arama kelimeleri korunur. */
export function applyPromptGroups(p: Product, g: PromptGroups): Product {
  const v = p.visual;
  const known = new Map<string, string>();
  for (const s of [{ scene: v.scene, stock: v.stock }, ...(v.scenes ?? []), ...(v.hasarScenes ?? []), ...(v.coverages ?? [])]) known.set(s.scene.trim(), s.stock);
  const withStock = (scene: string) => ({ scene, stock: known.get(scene) || stockFrom(scene) });
  const general = [...new Set(g.general.map((s) => s.trim()).filter(Boolean))];
  const hasar = [...new Set(g.hasar.map((s) => s.trim()).filter(Boolean))];
  const first = withStock(general[0] ?? v.scene);
  return {
    ...p,
    visual: {
      ...v,
      scene: first.scene,
      stock: first.stock,
      scenes: general.slice(1).map(withStock),
      hasarScene: hasar[0],
      hasarScenes: hasar.slice(1).map(withStock),
      coverages: g.coverages
        .map((c) => ({ name: c.name.trim(), scene: c.scene.trim() }))
        .filter((c) => c.name && c.scene)
        .map((c) => ({ name: c.name, ...withStock(c.scene) })),
    },
  };
}

export function samePrompts(a: PromptGroups, b: PromptGroups): boolean {
  const norm = (g: PromptGroups) =>
    JSON.stringify({
      general: g.general.map((s) => s.trim()).filter(Boolean),
      hasar: g.hasar.map((s) => s.trim()).filter(Boolean),
      coverages: g.coverages.map((c) => [c.name.trim(), c.scene.trim()]).filter(([n, s]) => n || s),
    });
  return norm(a) === norm(b);
}

/** Bir ürünün toplam istem sayısı (listede gösterilir). */
export function promptCount(p: Product): number {
  const g = promptGroups(p);
  return g.general.length + g.hasar.length + g.coverages.filter((c) => c.scene.trim()).length;
}

/* ---------- Sahnelerin Türkçesi (yalnızca gösterim için) ---------- */

/** İngilizce sahne tariflerini Türkçeye çevirme isteği: aynı sırada JSON dizi döner. */
export function buildSceneTrRequest(scenes: readonly string[]): { system: string; user: string; json: boolean; maxTokens: number } {
  return {
    system:
      'Görsel tariflerini sade, günlük Türkçeye çevir. Anlamı değiştirme, ekleme yapma. Yalnızca JSON döndür: {"tr": ["...", "..."]} — giriş sırasıyla, aynı sayıda.',
    user: JSON.stringify(scenes),
    json: true,
    maxTokens: 2000,
  };
}

/** Çeviri yanıtından dizi; sayı tutmazsa boş. Zaten Türkçe olan sahne olduğu gibi kalabilir. */
export function parseSceneTr(text: string, count: number): string[] {
  try {
    const m = text.match(/\{[\s\S]*\}/);
    const j = JSON.parse(m ? m[0] : text) as { tr?: unknown };
    const list = Array.isArray(j.tr) ? j.tr.map((x) => (typeof x === 'string' ? x.trim() : '')) : [];
    return list.length === count && list.every(Boolean) ? list : [];
  } catch {
    return [];
  }
}

/** Sahne Türkçe yazılmış görünüyorsa çeviriye gerek yok. */
export function looksTurkish(scene: string): boolean {
  return /[çğıöşüÇĞİÖŞÜ]/.test(scene) || /\b(ve|bir|ile|için|olan)\b/i.test(scene);
}
