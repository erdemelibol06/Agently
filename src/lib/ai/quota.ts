import type { ModelConfig, ResetZone } from './types';

/**
 * Kota hesabı. Her model için bugünkü kullanım telefonda sayılır;
 * sağlayıcı "kota doldu" derse model bir sonraki sıfırlamaya kadar atlanır.
 */

export interface UsageRecord {
  /** Kullanımın ait olduğu gün (sağlayıcının sıfırlama saat dilimine göre). */
  period: string;
  count: number;
  /** Saatlik sınırı olan sağlayıcılar için (UTC saat). */
  hour: string;
  hourCount: number;
  /** Bu zamana kadar kullanılmaz (ISO). */
  blockedUntil: string | null;
}

export type Availability =
  | { status: 'ok'; remaining: number | null; used: number; limit: number | null }
  | { status: 'exhausted' | 'blocked'; remaining: 0; used: number; limit: number | null; until: string };

const pad = (n: number) => String(n).padStart(2, '0');

/** Verilen saat dilimindeki takvim tarihi. */
export function dateInZone(zone: ResetZone, now: Date): string {
  if (zone === 'utc') return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const shifted = new Date(now.getTime() + pacificOffsetMinutes(now) * 60_000);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/**
 * ABD Pasifik saati farkı (dakika): yaz saatinde -420, kışın -480.
 * Yaz saati: Mart'ın 2. pazarı 02:00 – Kasım'ın 1. pazarı 02:00 (yerel).
 */
export function pacificOffsetMinutes(now: Date): number {
  const y = now.getUTCFullYear();
  const secondSundayMarch = nthSundayUtc(y, 2, 2); // Mart = 2 (0 tabanlı)
  const firstSundayNov = nthSundayUtc(y, 10, 1);
  // 02:00 PST = 10:00 UTC; 02:00 PDT = 09:00 UTC
  const dstStart = Date.UTC(y, 2, secondSundayMarch, 10);
  const dstEnd = Date.UTC(y, 10, firstSundayNov, 9);
  const t = now.getTime();
  return t >= dstStart && t < dstEnd ? -420 : -480;
}

function nthSundayUtc(year: number, month0: number, n: number): number {
  const firstWd = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  return 1 + ((7 - firstWd) % 7) + (n - 1) * 7;
}

export function hourKey(now: Date): string {
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}T${pad(now.getUTCHours())}`;
}

/** Bir sonraki günlük sıfırlama anı. */
export function nextReset(zone: ResetZone, now: Date): Date {
  const offset = zone === 'utc' ? 0 : pacificOffsetMinutes(now);
  const local = new Date(now.getTime() + offset * 60_000);
  const nextLocalMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return new Date(nextLocalMidnight - offset * 60_000);
}

export function emptyUsage(model: ModelConfig, now: Date): UsageRecord {
  return { period: dateInZone(model.reset, now), count: 0, hour: hourKey(now), hourCount: 0, blockedUntil: null };
}

/** Gün ya da saat değiştiyse sayaçları sıfırlar. */
export function normalizeUsage(model: ModelConfig, usage: UsageRecord | null | undefined, now: Date): UsageRecord {
  if (!usage) return emptyUsage(model, now);
  const period = dateInZone(model.reset, now);
  const hour = hourKey(now);
  return {
    period,
    count: usage.period === period ? usage.count : 0,
    hour,
    hourCount: usage.hour === hour ? usage.hourCount : 0,
    blockedUntil: usage.blockedUntil && new Date(usage.blockedUntil).getTime() > now.getTime() ? usage.blockedUntil : null,
  };
}

export function availability(model: ModelConfig, raw: UsageRecord | null | undefined, now: Date): Availability {
  const u = normalizeUsage(model, raw, now);
  const limit = model.dailyLimit;
  if (u.blockedUntil) return { status: 'blocked', remaining: 0, used: u.count, limit, until: u.blockedUntil };
  if (limit !== null && u.count >= limit) {
    return { status: 'exhausted', remaining: 0, used: u.count, limit, until: nextReset(model.reset, now).toISOString() };
  }
  if (model.hourlyLimit && u.hourCount >= model.hourlyLimit) {
    const nextHour = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours() + 1));
    return { status: 'exhausted', remaining: 0, used: u.count, limit, until: nextHour.toISOString() };
  }
  return { status: 'ok', remaining: limit === null ? null : limit - u.count, used: u.count, limit };
}

/** Başarılı istek: sayaç artar ve önceki "kota doldu" engeli kalkar (ör. faturalandırma açıldıktan sonra Test et). */
export function recordSuccess(model: ModelConfig, raw: UsageRecord | null | undefined, now: Date): UsageRecord {
  const u = normalizeUsage(model, raw, now);
  return { ...u, count: u.count + 1, hourCount: u.hourCount + 1, blockedUntil: null };
}

/**
 * Kota hatası alındığında modeli kapatır. Sağlayıcı kısa bir bekleme
 * söylediyse (ör. dakikalık sınır) o kadar, aksi halde gün sonuna kadar.
 */
export function recordQuotaError(model: ModelConfig, raw: UsageRecord | null | undefined, now: Date, retryAfterSec?: number): UsageRecord {
  const u = normalizeUsage(model, raw, now);
  const until =
    retryAfterSec && retryAfterSec > 0 && retryAfterSec < 6 * 3600
      ? new Date(now.getTime() + retryAfterSec * 1000)
      : nextReset(model.reset, now);
  return { ...u, blockedUntil: until.toISOString() };
}
