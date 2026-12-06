import type { DayDefinition, DayVisual } from './engine';

/**
 * Kullanıcının özel gün için yazdığı görsel sahneleri (gün kimliği → sahne listesi).
 * İlk sahne ana sahnedir; diğerleri alternatiflerde sırayla/karışık kullanılır.
 * Kayıt varsa günün hazır sahnelerinin yerine geçer; silinince hazır sahnelere dönülür.
 */
export type DayScenes = Record<string, string[]>;

export const DAY_SCENES_KEY = 'day_scenes';
export const MAX_DAY_SCENES = 8;
export const MIN_SCENE_LENGTH = 12;

export function parseDayScenes(raw: string | null | undefined): DayScenes {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw) as unknown;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const out: DayScenes = {};
    for (const [id, list] of Object.entries(obj as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const clean = cleanScenes(list.filter((x): x is string => typeof x === 'string'));
      if (clean.length > 0) out[id] = clean;
    }
    return out;
  } catch {
    return {};
  }
}

/** Boşlukları toplar, boş ve tekrar eden sahneleri atar, en fazla MAX_DAY_SCENES sahne bırakır. */
export function cleanScenes(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of list) {
    const t = s.replace(/\s+/g, ' ').trim();
    const k = t.toLocaleLowerCase('tr-TR');
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out.slice(0, MAX_DAY_SCENES);
}

/** Sahnenin ilk kelimelerinden stok fotoğraf araması. */
export function stockFromScene(scene: string): string {
  return scene
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => !/^(a|an|the|of|in|on|at|with|and|from|to|by)$/i.test(w))
    .slice(0, 4)
    .join(' ');
}

/** Günün şu an kullanılan sahneleri (düzenleme ekranında başlangıç değeri). */
export function scenesOf(def: Pick<DayDefinition, 'visual'>): string[] {
  const v = def.visual;
  if (!v) return [];
  return cleanScenes([v.scene, ...(v.scenes ?? []).map((s) => s.scene)]);
}

/** Kullanıcı sahnelerini güne uygular. Gerçek fotoğraf, albüm ve yer adı ayarları korunur. */
export function applyDayScenes(def: DayDefinition, scenes: string[] | undefined): DayDefinition {
  const list = cleanScenes(scenes ?? []);
  if (list.length === 0) return def;
  const base = def.visual;
  const [main, ...rest] = list;
  const keepStock = base && base.scene.trim() === main;
  const visual: DayVisual = {
    ...(base ?? {}),
    scene: main,
    stock: keepStock ? base.stock : stockFromScene(main),
    scenes: rest.map((scene) => {
      const old = base?.scenes?.find((s) => s.scene.trim() === scene);
      return { scene, stock: old?.stock ?? stockFromScene(scene) };
    }),
  };
  delete visual.ordered;
  return { ...def, visual };
}

export function applyAllDayScenes(defs: DayDefinition[], map: DayScenes): DayDefinition[] {
  return defs.map((d) => applyDayScenes(d, map[d.id]));
}

/** Kaydetmeden önce: kısa sahneler için uyarı listesi (boş = sorun yok). */
export function sceneProblems(list: string[]): string[] {
  const out: string[] = [];
  list.forEach((s, i) => {
    const t = s.trim();
    if (t && t.length < MIN_SCENE_LENGTH) out.push(`${i + 1}. sahne çok kısa; görselde ne olacağını birkaç kelimeyle anlatın.`);
  });
  return out;
}

/** Kaydedilecek liste hazır sahnelerle aynıysa kayıt tutulmaz (hazır sahne güncellemeleri kaçmasın). */
export function sameScenes(a: string[], b: string[]): boolean {
  const x = cleanScenes(a);
  const y = cleanScenes(b);
  return x.length === y.length && x.every((s, i) => s === y[i]);
}
