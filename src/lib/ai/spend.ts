/**
 * Yapay zekâ harcaması (saf mantık). Her model için ay ay başarılı/başarısız istek sayısı ve
 * tahmini maliyet tutulur. Ücretsiz modellerin maliyeti 0'dır; ücretli görsel hizmetlerinde
 * maliyet, uygulamanın gönderdiği ayarlarla görsel başına fiyattan hesaplanır (tahmini).
 */
import type { ModelKind, ProviderConfig } from './types';

/** text: metin yazımı, image: görsel üretimi, vision: görselin konuyla uyumunu denetleme. */
export type SpendKind = ModelKind | 'vision';

export const SPEND_KIND_LABELS: Record<SpendKind, string> = { text: 'Metin', image: 'Görsel', vision: 'Görsel denetimi' };

export interface SpendRow {
  providerId: string;
  modelId: string;
  /** "2026-12" */
  month: string;
  kind: SpendKind;
  ok: number;
  failed: number;
  /** USD */
  cost: number;
}

export const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Başarılı bir isteğin tahmini maliyeti (USD). */
export function callCost(p: Pick<ProviderConfig, 'paid' | 'pricing'> | undefined, kind: SpendKind): number {
  if (!p?.paid || kind !== 'image' || !p.pricing) return 0;
  return p.pricing.perImage;
}

export type PriceInfo = 'free' | 'paid' | 'unknown';

export function priceInfo(p: Pick<ProviderConfig, 'paid' | 'pricing' | 'custom'> | undefined): PriceInfo {
  if (!p) return 'unknown';
  if (p.custom) return 'unknown';
  return p.paid ? 'paid' : 'free';
}

export interface SpendLine {
  providerId: string;
  modelId: string;
  kind: SpendKind;
  ok: number;
  failed: number;
  cost: number;
}

export interface SpendSummary {
  lines: SpendLine[];
  requests: number;
  failed: number;
  cost: number;
  /** En eski kayıt ayı; hiç kayıt yoksa null. */
  since: string | null;
}

/** Ay verilirse yalnızca o ay, verilmezse tüm zamanlar. Maliyete, sonra istek sayısına göre sıralanır. */
export function summarizeSpend(rows: SpendRow[], month: string | null): SpendSummary {
  const map = new Map<string, SpendLine>();
  for (const r of rows) {
    if (month && r.month !== month) continue;
    const k = `${r.providerId}::${r.modelId}::${r.kind}`;
    const l = map.get(k) ?? { providerId: r.providerId, modelId: r.modelId, kind: r.kind, ok: 0, failed: 0, cost: 0 };
    l.ok += r.ok;
    l.failed += r.failed;
    l.cost += r.cost;
    map.set(k, l);
  }
  const lines = [...map.values()].sort((a, b) => b.cost - a.cost || b.ok + b.failed - (a.ok + a.failed) || a.providerId.localeCompare(b.providerId));
  for (const l of lines) l.cost = Math.round(l.cost * 1000) / 1000;
  const months = rows.map((r) => r.month).sort();
  return {
    lines,
    requests: lines.reduce((n, l) => n + l.ok, 0),
    failed: lines.reduce((n, l) => n + l.failed, 0),
    cost: Math.round(lines.reduce((n, l) => n + l.cost, 0) * 1000) / 1000,
    since: months[0] ?? null,
  };
}

/* ---------- Aylık harcama sınırı ---------- */

export const SPEND_LIMIT_KEY = 'spend_limit_try';

/** Kayıtlı sınır (TL); boş, sıfır ya da bozuksa sınır yok. */
export function parseLimit(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const n = Number(String(raw).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

export interface LimitState {
  limitTry: number;
  /** Bu ayki tahmini harcama (TL); kur bilinmiyorsa null. */
  usedTry: number | null;
  /** 0–1+; kur bilinmiyorsa null. */
  ratio: number | null;
  /** Ücretli modeller durduruldu mu? Kur bilinmiyorsa (tutar hesaplanamadığı için) güvenli tarafta kalınır. */
  blocked: boolean;
  reason: 'ok' | 'reached' | 'no-rate';
}

export function limitState(monthCostUsd: number, limitTry: number | null, rate: number | null): LimitState | null {
  if (limitTry === null) return null;
  if (!rate || rate <= 0) return { limitTry, usedTry: null, ratio: null, blocked: monthCostUsd > 0, reason: monthCostUsd > 0 ? 'no-rate' : 'ok' };
  const usedTry = Math.round(monthCostUsd * rate * 100) / 100;
  const ratio = usedTry / limitTry;
  return { limitTry, usedTry, ratio, blocked: ratio >= 1, reason: ratio >= 1 ? 'reached' : 'ok' };
}
