/**
 * Gün ekranındaki şablon çipleri (saf mantık): en çok kullanılan birkaç şablon öne çıkar,
 * gerisi "Diğer şablonlar" altında kalır.
 */

export const QUICK_TEMPLATE_COUNT = 5;

export interface QuickTemplateInput<T extends string> {
  /** Açık şablonlar, ayarlardaki sırayla. */
  enabled: T[];
  /** Bu görselde şu an kullanılan şablon: her zaman ilk sırada. */
  current: T;
  /** Bu içerik türünün varsayılan şablonu (özel gün ya da bilgi içeriği). */
  defaults: T[];
  /** Onaylanan içeriklerde kullanılan şablonlar (en yeniden eskiye, boş olanlar sayılmaz). */
  used: (string | null)[];
  /** Performans ağırlıkları (başarılı şablonlar daha yüksek). */
  weights?: Partial<Record<string, number>>;
  count?: number;
}

/** Öne çıkan şablonlar ve geri kalanlar. Sıra: şu anki, en çok kullanılanlar, varsayılan, başarılılar, ayar sırası. */
export function quickTemplates<T extends string>(i: QuickTemplateInput<T>): { top: T[]; rest: T[] } {
  const n = Math.max(1, i.count ?? QUICK_TEMPLATE_COUNT);
  const pool = i.enabled.includes(i.current) ? i.enabled : [i.current, ...i.enabled];
  const uses = new Map<string, number>();
  for (const u of i.used) if (u) uses.set(u, (uses.get(u) ?? 0) + 1);
  const order = new Map(pool.map((id, k) => [id, k]));
  const ranked = [...pool].sort((a, b) => {
    if (a === i.current) return -1;
    if (b === i.current) return 1;
    const du = (uses.get(b) ?? 0) - (uses.get(a) ?? 0);
    if (du !== 0) return du;
    const dd = Number(i.defaults.includes(b)) - Number(i.defaults.includes(a));
    if (dd !== 0) return dd;
    const dw = (i.weights?.[b] ?? 1) - (i.weights?.[a] ?? 1);
    if (dw !== 0) return dw;
    return order.get(a)! - order.get(b)!;
  });
  const topSet = new Set(ranked.slice(0, n));
  // Öne çıkanlar sıralı, diğerleri ayarlardaki sırayla.
  return { top: ranked.slice(0, n), rest: pool.filter((id) => !topSet.has(id)) };
}
