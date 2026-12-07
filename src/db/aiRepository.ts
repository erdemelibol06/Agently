import type { SQLiteDatabase } from 'expo-sqlite';
import type { ImageStat, TopicGroup } from '@/lib/ai/smartOrder';
import type { UsageRecord } from '@/lib/ai/quota';
import type { SpendKind, SpendRow } from '@/lib/ai/spend';
import { getSetting, setSetting } from './repositories';

export interface StoredUsage extends UsageRecord {
  lastError: string | null;
  lastUsedAt: string | null;
}

const usageKey = (providerId: string, modelId: string) => `${providerId}::${modelId}`;

export async function getAllUsage(db: SQLiteDatabase): Promise<Map<string, StoredUsage>> {
  const rows = await db.getAllAsync<{
    provider_id: string;
    model_id: string;
    period: string;
    count: number;
    hour: string;
    hour_count: number;
    blocked_until: string | null;
    last_error: string | null;
    last_used_at: string | null;
  }>('SELECT * FROM ai_usage');
  const map = new Map<string, StoredUsage>();
  for (const r of rows) {
    map.set(usageKey(r.provider_id, r.model_id), {
      period: r.period,
      count: r.count,
      hour: r.hour,
      hourCount: r.hour_count,
      blockedUntil: r.blocked_until,
      lastError: r.last_error,
      lastUsedAt: r.last_used_at,
    });
  }
  return map;
}

export function lookupUsage(map: Map<string, StoredUsage>, providerId: string, modelId: string): StoredUsage | undefined {
  return map.get(usageKey(providerId, modelId));
}

export async function getUsage(db: SQLiteDatabase, providerId: string, modelId: string): Promise<StoredUsage | null> {
  const map = await getAllUsage(db);
  return lookupUsage(map, providerId, modelId) ?? null;
}

export async function saveUsage(
  db: SQLiteDatabase,
  providerId: string,
  modelId: string,
  u: UsageRecord,
  extra: { lastError?: string | null; used?: boolean } = {},
): Promise<void> {
  await db.runAsync(
    `INSERT INTO ai_usage (provider_id, model_id, period, count, hour, hour_count, blocked_until, last_error, last_used_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(provider_id, model_id) DO UPDATE SET
       period = excluded.period, count = excluded.count, hour = excluded.hour, hour_count = excluded.hour_count,
       blocked_until = excluded.blocked_until, last_error = excluded.last_error,
       last_used_at = COALESCE(excluded.last_used_at, ai_usage.last_used_at)`,
    providerId,
    modelId,
    u.period,
    u.count,
    u.hour,
    u.hourCount,
    u.blockedUntil,
    extra.lastError ?? null,
    extra.used ? new Date().toISOString() : null,
  );
}

/* ---------- Sağlayıcı tercihleri (açık/kapalı, sıra) ---------- */

export interface AiPrefs {
  enabled: Record<string, boolean>;
  order: { text: string[]; image: string[] };
}

const PREFS_KEY = 'ai_prefs';

export async function getAiPrefs(db: SQLiteDatabase): Promise<Partial<AiPrefs>> {
  const raw = await getSetting(db, PREFS_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Partial<AiPrefs>;
  } catch {
    return {};
  }
}

export async function saveAiPrefs(db: SQLiteDatabase, prefs: AiPrefs): Promise<void> {
  await setSetting(db, PREFS_KEY, JSON.stringify(prefs));
}

/* ---------- Görsel denetimi istatistikleri (akıllı sıra) ---------- */

export async function getImageStats(db: SQLiteDatabase): Promise<ImageStat[]> {
  const rows = await db.getAllAsync<{ provider_id: string; topic_group: TopicGroup; accepted: number; rejected: number }>('SELECT * FROM image_stats');
  return rows.map((r) => ({ providerId: r.provider_id, group: r.topic_group, accepted: r.accepted, rejected: r.rejected }));
}

export async function recordImageVerdict(db: SQLiteDatabase, providerId: string, group: TopicGroup, accepted: boolean): Promise<void> {
  await db.runAsync(
    `INSERT INTO image_stats (provider_id, topic_group, accepted, rejected) VALUES (?, ?, ?, ?)
     ON CONFLICT (provider_id, topic_group) DO UPDATE SET accepted = accepted + excluded.accepted, rejected = rejected + excluded.rejected`,
    providerId,
    group,
    accepted ? 1 : 0,
    accepted ? 0 : 1,
  );
}

export async function resetImageStats(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM image_stats');
}

/* ---------- Harcama (model başına ay ay istek sayısı ve tahmini maliyet) ---------- */

export async function recordSpend(db: SQLiteDatabase, r: { providerId: string; modelId: string; month: string; kind: SpendKind; ok: boolean; cost: number }): Promise<void> {
  await db.runAsync(
    `INSERT INTO ai_spend (provider_id, model_id, month, kind, ok, failed, cost) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (provider_id, model_id, month, kind) DO UPDATE SET ok = ok + excluded.ok, failed = failed + excluded.failed, cost = cost + excluded.cost`,
    r.providerId,
    r.modelId,
    r.month,
    r.kind,
    r.ok ? 1 : 0,
    r.ok ? 0 : 1,
    r.ok ? r.cost : 0,
  );
}

export async function getSpendRows(db: SQLiteDatabase): Promise<SpendRow[]> {
  const rows = await db.getAllAsync<{ provider_id: string; model_id: string; month: string; kind: SpendKind; ok: number; failed: number; cost: number }>(
    'SELECT * FROM ai_spend',
  );
  return rows.map((r) => ({ providerId: r.provider_id, modelId: r.model_id, month: r.month, kind: r.kind, ok: r.ok, failed: r.failed, cost: r.cost }));
}

export async function resetSpend(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM ai_spend');
}
