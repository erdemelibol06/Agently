/**
 * Sunucuda görsel üretimi (saf mantık, uygulama ve sunucu ortak). Uygulama, görseli eksik günleri ve kullanıcının model
 * sırasını sunucuya bildirir; sunucu görselleri üretir, konuya uygunluğunu denetler, uygulama açılınca Havuz'a alınır.
 * Anahtarlar bildirilmez: sunucu kendi şifreli kasasındaki (web'de girilen) anahtarları adlarıyla okur.
 */
import type { DayContext } from '../ai/prompts';

export interface ProdCandidate {
  providerId: string;
  providerName: string;
  modelId: string;
  /** Anahtar alanı → sunucudaki gizli değer adı (ör. apiKey → ai_key_gemini). */
  keyNames: Record<string, string>;
  /** Zorunlu anahtar alanları (biri sunucuda yoksa bu model atlanır). */
  required: string[];
  /** Ücretli model: görsel başına tahmini ücret (USD). */
  cost: number;
}

export interface ProdChecker {
  providerId: string;
  providerName: string;
  models: string[];
  keyNames: Record<string, string>;
}

export interface ProdJob {
  key: string;
  dayId: string;
  occStart: string;
  day: DayContext;
  styles: number[];
  /** Stok aramasında kaçınılacak sözcükler. */
  avoid: string[];
  /** Bu günde iki görseli elenen sağlayıcı: sona alınır. */
  avoidProvider: string | null;
}

export interface ProdPlan {
  image: ProdCandidate[];
  checkers: ProdChecker[];
  text: ProdCandidate[];
  jobs: ProdJob[];
  excludeUrls: string[];
}

export const TRIES_PER_ALTERNATIVE = 3;
export const MAX_CHECKS_PER_DAY = 7;
export const STOCK_PROVIDERS = ['pexels', 'pixabay'];

const KEY_NAME = /^ai_key_[a-z0-9_-]{1,60}$/i;
const str = (x: unknown, max = 200) => (typeof x === 'string' ? x.slice(0, max) : '');

function keyNamesOf(x: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries((x ?? {}) as Record<string, unknown>)) if (/^[a-zA-Z]{1,30}$/.test(k) && typeof v === 'string' && KEY_NAME.test(v)) out[k] = v;
  return out;
}

const cand = (c: any): ProdCandidate | null =>
  c && typeof c.providerId === 'string' && typeof c.modelId === 'string'
    ? { providerId: str(c.providerId, 60), providerName: str(c.providerName, 80), modelId: str(c.modelId, 160), keyNames: keyNamesOf(c.keyNames), required: Array.isArray(c.required) ? c.required.filter((r: unknown) => typeof r === 'string').slice(0, 5) : [], cost: Number.isFinite(c.cost) && c.cost >= 0 ? c.cost : 0 }
    : null;

export function parseProdPlan(raw: unknown): ProdPlan | null {
  const j = raw as any;
  if (!j || !Array.isArray(j.image) || !Array.isArray(j.jobs)) return null;
  const jobs: ProdJob[] = [];
  for (const x of j.jobs.slice(0, 60)) {
    if (!x || typeof x.key !== 'string' || typeof x.dayId !== 'string' || typeof x.occStart !== 'string' || typeof x.day?.name !== 'string') continue;
    const styles = Array.isArray(x.styles) ? x.styles.filter((s: unknown) => Number.isInteger(s) && (s as number) >= 0 && (s as number) < 10).slice(0, 3) : [];
    if (styles.length === 0) continue;
    jobs.push({
      key: str(x.key),
      dayId: str(x.dayId),
      occStart: str(x.occStart, 40),
      day: x.day as DayContext,
      styles,
      avoid: Array.isArray(x.avoid) ? x.avoid.filter((a: unknown) => typeof a === 'string').slice(0, 30) : [],
      avoidProvider: typeof x.avoidProvider === 'string' ? x.avoidProvider : null,
    });
  }
  return {
    image: j.image.map(cand).filter(Boolean).slice(0, 20) as ProdCandidate[],
    text: (Array.isArray(j.text) ? j.text : []).map(cand).filter(Boolean).slice(0, 20) as ProdCandidate[],
    checkers: (Array.isArray(j.checkers) ? j.checkers : [])
      .filter((c: any) => c && typeof c.providerId === 'string' && Array.isArray(c.models))
      .map((c: any) => ({ providerId: str(c.providerId, 60), providerName: str(c.providerName, 80), models: c.models.filter((m: unknown) => typeof m === 'string').slice(0, 6), keyNames: keyNamesOf(c.keyNames) }))
      .slice(0, 6),
    jobs,
    excludeUrls: Array.isArray(j.excludeUrls) ? j.excludeUrls.filter((u: unknown) => typeof u === 'string').slice(0, 500) : [],
  };
}

/** Bir işin kimliği: gün + istenen alternatifler (Havuz'dan görsel silinirse iş yeniden yapılabilir). */
export const prodJobRef = (j: Pick<ProdJob, 'key' | 'styles'>) => `${j.key}|${j.styles.join(',')}`;

/** Sağlayıcı sırası: bu günde iki görseli elenen sağlayıcı sona. */
export function orderFor(list: ProdCandidate[], demote: string | null): ProdCandidate[] {
  if (!demote || list.length < 2) return list;
  return [...list.filter((c) => c.providerId !== demote), ...list.filter((c) => c.providerId === demote)];
}

/** Zorunlu anahtarların hepsi var mı? */
export const hasRequired = (c: Pick<ProdCandidate, 'required'>, keys: Record<string, string>) => c.required.every((f) => !!keys[f]);
