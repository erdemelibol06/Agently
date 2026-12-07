/** Ana sayfa panosu: açılıp kapanabilen paneller (saf mantık). */

export type PanelId = 'durum' | 'performans' | 'harcama';

export const PANELS_KEY = 'home_panels';

export type PanelState = Record<PanelId, boolean>;

export const DEFAULT_PANELS: PanelState = { durum: true, performans: true, harcama: false };

export function parsePanels(raw: string | null): PanelState {
  if (!raw) return { ...DEFAULT_PANELS };
  try {
    const v = JSON.parse(raw) as Partial<Record<string, unknown>>;
    const out = { ...DEFAULT_PANELS };
    for (const k of Object.keys(out) as PanelId[]) if (typeof v?.[k] === 'boolean') out[k] = v[k] as boolean;
    return out;
  } catch {
    return { ...DEFAULT_PANELS };
  }
}

/** Sıradaki paylaşım: tarihi gelmiş/geçmiş olan "zamanı geldi" olarak işaretlenir. */
export function nextReadyPost<T extends { status: string; scheduledAt: string }>(posts: T[], nowStamp: string): { post: T; due: boolean } | null {
  const ready = posts.filter((p) => p.status === 'ready').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  if (ready.length === 0) return null;
  return { post: ready[0], due: ready[0].scheduledAt <= nowStamp };
}
