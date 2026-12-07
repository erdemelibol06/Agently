/**
 * Havuz bölümleri (saf mantık): her içerik günü üç bölümden birindedir.
 *  - secim: görselleri hazır, kullanıcının seçip onaylaması bekleniyor
 *  - onayli: onaylandı ya da paylaşıldı
 *  - hazirlanacak: görseli henüz yok (sırada, üretiliyor ya da uygun görsel bulunamadı)
 */

export type PoolSection = 'secim' | 'onayli' | 'hazirlanacak';

/** Akış sırası: Hazırlanıyor → Seçim bekliyor → Onaylandı (→ Paylaşıldı). */
export const POOL_SECTIONS: PoolSection[] = ['hazirlanacak', 'secim', 'onayli'];

export const SECTION_LABELS: Record<PoolSection, string> = {
  secim: 'Seçim bekliyor',
  onayli: 'Onaylandı',
  hazirlanacak: 'Hazırlanıyor',
};

export interface SectionInput {
  hasPost: boolean;
  itemCount: number;
}

export function sectionOf(e: SectionInput): PoolSection {
  if (e.hasPost) return 'onayli';
  return e.itemCount > 0 ? 'secim' : 'hazirlanacak';
}

export function parseSection(v: unknown): PoolSection | null {
  return typeof v === 'string' && (POOL_SECTIONS as string[]).includes(v) ? (v as PoolSection) : null;
}

export interface DashboardCounts {
  shared: number;
  /** Bu ay paylaşılan. */
  sharedThisMonth: number;
  ready: number;
  waiting: number;
  todo: number;
}

/** Ana sayfa panosu sayıları. `entries` önümüzdeki 30 günün içerik günleri, `posts` tüm onaylananlar. */
export function dashboardCounts(entries: SectionInput[], posts: { status: string; scheduledAt: string }[], month: string): DashboardCounts {
  let waiting = 0;
  let todo = 0;
  for (const e of entries) {
    const s = sectionOf(e);
    if (s === 'secim') waiting++;
    else if (s === 'hazirlanacak') todo++;
  }
  const shared = posts.filter((p) => p.status === 'shared');
  return {
    shared: shared.length,
    sharedThisMonth: shared.filter((p) => p.scheduledAt.startsWith(month)).length,
    ready: posts.filter((p) => p.status === 'ready').length,
    waiting,
    todo,
  };
}

/** Bölüm açılışta hangisi olsun: seçim bekleyen varsa o, yoksa onaylanan, o da yoksa hazırlanacak. */
export function initialSection(c: { waiting: number; ready: number; todo: number }): PoolSection {
  if (c.waiting > 0) return 'secim';
  if (c.ready > 0) return 'onayli';
  return c.todo > 0 ? 'hazirlanacak' : 'secim';
}

/** Detay ekranında onaydan sonra geçilecek sıradaki seçim bekleyen gün. */
export function nextWaitingKey(entries: (SectionInput & { key: string })[], current: string): string | null {
  const list = entries.filter((e) => sectionOf(e) === 'secim');
  const i = list.findIndex((e) => e.key === current);
  const rest = i >= 0 ? [...list.slice(i + 1), ...list.slice(0, i)] : list;
  return rest.find((e) => e.key !== current)?.key ?? null;
}
