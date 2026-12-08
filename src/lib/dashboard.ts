/** Ana sayfa panosu: açılıp kapanabilen paneller (saf mantık). */

export type PanelId = 'hafta' | 'gecmis' | 'durum' | 'performans' | 'harcama';

export const PANELS_KEY = 'home_panels';

export type PanelState = Record<PanelId, boolean>;

// "Geçmişte bu hafta" kapalı gelir; bakmak istendiğinde açılır.
export const DEFAULT_PANELS: PanelState = { hafta: true, gecmis: false, durum: true, performans: true, harcama: false };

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

export type WeekState = 'shared' | 'ready' | 'waiting' | 'todo';

export interface WeekInput {
  key: string;
  start: string;
  name: string;
  postId: number | null;
  postStatus: string | null;
  itemCount: number;
}

export interface WeekItem extends WeekInput {
  state: WeekState;
}

export const WEEK_STATE_LABELS: Record<WeekState, string> = { shared: 'Paylaşıldı', ready: 'Onaylandı', waiting: 'Seçim bekliyor', todo: 'Hazırlanıyor' };

/** "Bu hafta" şeridi: bugünden itibaren 7 günün içerikleri, tarih sırasıyla. */
export function weekStrip(entries: WeekInput[], today: string, days = 7): WeekItem[] {
  const [y, m, d] = today.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + days - 1)).toISOString().slice(0, 10);
  return entries
    .filter((e) => e.start >= today && e.start <= end)
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, 'tr'))
    .map((e) => ({
      ...e,
      state: e.postId !== null ? (e.postStatus === 'shared' ? 'shared' : 'ready') : e.itemCount > 0 ? 'waiting' : 'todo',
    }));
}
