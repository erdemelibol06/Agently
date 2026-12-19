/** Sunucu bildirimlerinin saf hesapları (test edilebilir): paylaşım saati ve boş günler. Türkiye saati UTC+3 (yaz saati yok). */

export interface PlannedPost {
  id: number;
  name: string;
  /** Yerel saat: "YYYY-MM-DDTHH:MM" */
  at: string;
  status: string;
}

const TR_OFFSET = 3 * 3600_000;

/** "2026-12-23T10:00" (Türkiye saati) → epoch ms. Geçersizse NaN. */
export function trTime(local: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local)) return NaN;
  return Date.parse(local.slice(0, 16) + ':00+03:00');
}

/** Epoch → Türkiye tarihi "YYYY-MM-DD" ve saat (0-23). */
export function trDate(ms: number): { date: string; hour: number; minute: number } {
  const d = new Date(ms + TR_OFFSET);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

/** Saati son `windowMs` içinde gelmiş, henüz bildirilmemiş, paylaşılmayı bekleyen içerikler. */
export function duePosts(posts: PlannedPost[], nowMs: number, sent: Set<string>, windowMs = 20 * 60_000): PlannedPost[] {
  return posts.filter((p) => {
    if (p.status !== 'ready') return false;
    const t = trTime(p.at);
    return Number.isFinite(t) && t <= nowMs && nowMs - t < windowMs && !sent.has(reminderRef(p));
  });
}
export const reminderRef = (p: PlannedPost) => `${p.id}|${p.at}`;

/** Bugünden başlayarak `days` gün içinde planlı (ready) içerik olmayan günler. */
export function emptyDays(posts: PlannedPost[], nowMs: number, days = 7): string[] {
  const busy = new Set(posts.filter((p) => p.status === 'ready' || p.status === 'shared').map((p) => p.at.slice(0, 10)));
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = trDate(nowMs + i * 86_400_000).date;
    if (!busy.has(d)) out.push(d);
  }
  return out;
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const trDay = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/** Sabah planlama uyarısı: önümüzdeki 3 günde boş gün varsa metin, yoksa null. */
export function planWarning(posts: PlannedPost[], nowMs: number): { title: string; body: string } | null {
  const empty = emptyDays(posts, nowMs, 7);
  const soon = empty.filter((d) => d <= trDate(nowMs + 2 * 86_400_000).date);
  if (soon.length === 0) return null;
  const list = soon.map(trDay).join(', ');
  return {
    title: 'Planda boş günler var',
    body: `${list} için planlı paylaşım yok.${empty.length > soon.length ? ` Önümüzdeki 7 günde toplam ${empty.length} gün boş.` : ''} Dokunup içerik hazırlayın.`,
  };
}

/** Anlık görüntüden (eşitleme verisi) planlı içerikleri çıkarır. */
export function postsFromSnapshot(snap: unknown): PlannedPost[] {
  const rows = (snap as { tables?: { posts?: Record<string, unknown>[] } })?.tables?.posts;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => ({ id: Number(r.id), name: String(r.name ?? 'Paylaşım').slice(0, 120), at: String(r.scheduled_at ?? ''), status: String(r.status ?? '') }))
    .filter((p) => Number.isInteger(p.id) && p.at.length >= 16);
}

/** Eşitleme verisindeki sözlük kontrolü (uygulama terimler bitince yazar). */
export function glossaryReviewOf(snap: unknown): string | null {
  const rows = (snap as { tables?: { app_settings?: { key: string; value: unknown }[] } })?.tables?.app_settings;
  const r = Array.isArray(rows) ? rows.find((x) => x.key === 'glossary_review') : undefined;
  if (!r || typeof r.value !== 'string') return null;
  try {
    const v = JSON.parse(r.value) as { at?: string; missed?: unknown[] };
    return typeof v.at === 'string' ? `${v.at}|${Array.isArray(v.missed) ? v.missed.length : 0}` : null;
  } catch {
    return null;
  }
}
