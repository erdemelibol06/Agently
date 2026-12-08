import type { ModelConfig } from './types';
import type { SpendRow } from './spend';

/**
 * Kullanıcının hizmet başına koyduğu kullanım sınırları (günlük / aylık istek adedi).
 * Ücretli hizmetlerde beklenmedik fatura olmasın, ücretsiz haklı hizmetlerde de hak aşılmasın diye.
 * Günlük sınır yapılandırmadaki tahmini sınırın yerine geçer; aylık sınır o ayın tüm isteklerini (metin, görsel,
 * denetim) sayar.
 */

export const LIMITS_KEY = 'ai_limits';

export interface UsageLimit {
  daily: number | null;
  monthly: number | null;
}

export type UsageLimits = Record<string, UsageLimit>;

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : null);

export function parseLimits(raw: string | null | undefined): UsageLimits {
  try {
    const j = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: UsageLimits = {};
    for (const [id, v] of Object.entries(j ?? {})) {
      const o = v as { daily?: unknown; monthly?: unknown };
      const lim = { daily: num(o?.daily), monthly: num(o?.monthly) };
      if (lim.daily !== null || lim.monthly !== null) out[id] = lim;
    }
    return out;
  } catch {
    return {};
  }
}

/** "12" → 12, boş → null (sınır yok / varsayılan). */
export function parseLimitInput(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t.replace(/[^\d]/g, ''));
  return Number.isFinite(n) && t.replace(/[^\d]/g, '') !== '' ? n : null;
}

/** Günlük sınır kullanıcı koyduysa onunla değiştirilmiş model. */
export function effectiveModel(m: ModelConfig, lim: UsageLimit | undefined): ModelConfig {
  return lim?.daily !== null && lim?.daily !== undefined ? { ...m, dailyLimit: lim.daily } : m;
}

/** Bu ay bu hizmete yapılan istek sayısı (başarılı + başarısız). */
export function monthlyUsed(rows: SpendRow[], providerId: string, month: string): number {
  return rows.filter((r) => r.providerId === providerId && r.month === month).reduce((s, r) => s + r.ok + r.failed, 0);
}

/** Aylık sınır doldu mu? */
export function monthlyExhausted(rows: SpendRow[], providerId: string, month: string, lim: UsageLimit | undefined): boolean {
  return lim?.monthly !== null && lim?.monthly !== undefined && monthlyUsed(rows, providerId, month) >= lim.monthly;
}

/** Bir sonraki ayın ilk günü (yerel saat, ISO) — "aylık sınır doldu, yenilenme" için. */
export function nextMonthStart(now: Date): string {
  return new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();
}
