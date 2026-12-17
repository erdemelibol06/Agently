import type { SQLiteDatabase } from 'expo-sqlite';
import config from '@/config/aiModels.json';
import { getAiPrefs, getAllUsage, getImageStats, getSpendRows, lookupUsage, recordSpend, saveAiPrefs, saveUsage, type AiPrefs, type StoredUsage } from '@/db/aiRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { smartOrder, type TopicGroup } from '@/lib/ai/smartOrder';
import * as adapters from '@/lib/ai/adapters';
import { mergeOrder, runChain, type Attempt, type Candidate, type ChainResult } from '@/lib/ai/chain';
import { availability, normalizeUsage, recordQuotaError, recordSuccess, type Availability } from '@/lib/ai/quota';
import { callCost, monthOf, type SpendRow } from '@/lib/ai/spend';
import { effectiveModel, LIMITS_KEY, monthlyExhausted, nextMonthStart, parseLimits, type UsageLimit, type UsageLimits } from '@/lib/ai/limits';
import { spendLimitStatus } from './spendLimit';
import type { ModelConfig, ModelKind, ProviderConfig } from '@/lib/ai/types';
import { downloadImage, saveBase64Image } from '@/lib/media';
import { getKeys, isConfiguredWith } from '@/lib/secrets';

export const PROVIDERS: ProviderConfig[] = config.providers as ProviderConfig[];
const DEFAULT_ORDER = config.defaultOrder as { text: string[]; image: string[] };

export function findProvider(id: string): ProviderConfig | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

export function modelFor(provider: ProviderConfig, kind: ModelKind): ModelConfig | undefined {
  return provider.models.find((m) => m.kind === kind);
}

/* ---------- Tercihler ---------- */

/**
 * Sonradan "açık" olarak eklenen hizmetler: kayıtlı tercihlerde kapalı görünse bile bir kez açılır
 * ve kayıtlı sırada varsayılan yerine (ör. Gemini'nin hemen altına) taşınır. Kullanıcı sonra kapatırsa kapalı kalır.
 */
const FORCE_ON: { id: string; flag: string; after: string }[] = [{ id: 'zhipu-cogview', flag: 'force_on_zhipu_v1', after: 'gemini' }];

async function applyForcedDefaults(db: SQLiteDatabase, stored: Partial<AiPrefs>): Promise<Partial<AiPrefs>> {
  let changed = false;
  for (const f of FORCE_ON) {
    if ((await getSetting(db, f.flag)) === '1') continue;
    await setSetting(db, f.flag, '1');
    if (!stored.enabled && !stored.order) continue; // Kayıtlı tercih yok: varsayılanlar zaten geçerli.
    stored = { ...stored, enabled: { ...(stored.enabled ?? {}), [f.id]: true } };
    if (stored.order?.image) {
      const list = stored.order.image.filter((id) => id !== f.id);
      const at = list.indexOf(f.after);
      list.splice(at >= 0 ? at + 1 : list.length, 0, f.id);
      stored = { ...stored, order: { ...stored.order, image: list } };
    }
    changed = true;
  }
  if (changed) {
    const full = stored as AiPrefs;
    await saveAiPrefs(db, { enabled: full.enabled ?? {}, order: { text: full.order?.text ?? [], image: full.order?.image ?? [] } });
  }
  return stored;
}

export async function loadPrefs(db: SQLiteDatabase): Promise<AiPrefs> {
  const stored = await applyForcedDefaults(db, await getAiPrefs(db));
  const enabled: Record<string, boolean> = {};
  for (const p of PROVIDERS) enabled[p.id] = stored.enabled?.[p.id] ?? p.defaultEnabled;
  return {
    enabled,
    order: { text: mergeOrder(stored.order?.text, DEFAULT_ORDER.text), image: mergeOrder(stored.order?.image, DEFAULT_ORDER.image) },
  };
}

export async function setProviderEnabled(db: SQLiteDatabase, providerId: string, value: boolean): Promise<void> {
  const prefs = await loadPrefs(db);
  prefs.enabled[providerId] = value;
  await saveAiPrefs(db, prefs);
}

export async function moveProvider(db: SQLiteDatabase, kind: ModelKind, providerId: string, delta: -1 | 1): Promise<void> {
  const prefs = await loadPrefs(db);
  const list = [...prefs.order[kind]];
  const i = list.indexOf(providerId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  prefs.order[kind] = list;
  await saveAiPrefs(db, prefs);
}

/* ---------- Durum (ekranlar için) ---------- */

export interface ModelStatus {
  model: ModelConfig;
  availability: Availability;
  lastError: string | null;
}

export interface ProviderStatus {
  provider: ProviderConfig;
  enabled: boolean;
  configured: boolean;
  models: ModelStatus[];
}

export interface AiState {
  prefs: AiPrefs;
  providers: Record<string, ProviderStatus>;
}

/* ---------- Kullanım sınırları (kullanıcının koyduğu günlük/aylık adet) ---------- */

export async function getUsageLimits(db: SQLiteDatabase): Promise<UsageLimits> {
  return parseLimits(await getSetting(db, LIMITS_KEY).catch(() => null));
}

export async function setUsageLimit(db: SQLiteDatabase, providerId: string, lim: UsageLimit): Promise<void> {
  const all = await getUsageLimits(db);
  if (lim.daily === null && lim.monthly === null) delete all[providerId];
  else all[providerId] = lim;
  await setSetting(db, LIMITS_KEY, JSON.stringify(all));
}

/** Günlük sınır + aylık sınır uygulanmış kullanılabilirlik. */
function limitedAvailability(m: ModelConfig, u: StoredUsage | null | undefined, lim: UsageLimit | undefined, spend: SpendRow[], providerId: string, now: Date): Availability {
  const a = availability(effectiveModel(m, lim), u, now);
  if (a.status === 'ok' && monthlyExhausted(spend, providerId, monthOf(now), lim)) {
    return { status: 'exhausted', remaining: 0, used: a.used, limit: a.limit, until: nextMonthStart(now) };
  }
  return a;
}

export async function loadAiState(db: SQLiteDatabase, now = new Date()): Promise<AiState> {
  const [prefs, usage, limits, spend] = await Promise.all([loadPrefs(db), getAllUsage(db), getUsageLimits(db), getSpendRows(db).catch(() => [] as SpendRow[])]);
  const providers: Record<string, ProviderStatus> = {};
  for (const p of PROVIDERS) {
    const keys = await getKeys(p);
    providers[p.id] = {
      provider: p,
      enabled: prefs.enabled[p.id],
      configured: isConfiguredWith(p, keys),
      models: p.models.map((m) => {
        const u = lookupUsage(usage, p.id, m.id);
        return { model: effectiveModel(m, limits[p.id]), availability: limitedAvailability(m, u, limits[p.id], spend, p.id, now), lastError: u?.lastError ?? null };
      }),
    };
  }
  return { prefs, providers };
}

/** Görsel sırasında şu an kullanılacak ilk sağlayıcı (kota etiketi için). */
export function activeProvider(state: AiState, kind: ModelKind): { status: ProviderStatus; model: ModelStatus } | 'none-configured' | 'all-exhausted' {
  let anyConfigured = false;
  for (const id of state.prefs.order[kind]) {
    const s = state.providers[id];
    if (!s || !s.enabled || !s.configured) continue;
    anyConfigured = true;
    const m = s.models.find((x) => x.model.kind === kind);
    if (m && m.availability.status === 'ok') return { status: s, model: m };
  }
  return anyConfigured ? 'all-exhausted' : 'none-configured';
}

/* ---------- Üretim ---------- */

interface RunOptions {
  /** Yalnızca bu sağlayıcıyı dene (Test et için). Kapalı olsa da denenir. */
  only?: string;
  /** Bu sağlayıcı sıranın sonuna alınır (başka modelle yeniden üretim). */
  demote?: string | null;
  /** Bu sağlayıcılar sıranın başına alınır (gerçek fotoğraf günlerinde stok siteleri). */
  prefer?: string[];
  /** Akıllı sıra açıksa bu konu türünde en başarılı modeller öne alınır. */
  topicGroup?: TopicGroup;
}

const SMART_KEY = 'ai_smart_image_order';

/** "Konuya göre en iyi model" açık mı? Varsayılan açık; kullanıcı kapatırsa yalnızca kendi sırası geçerli. */
export async function getSmartImageOrder(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, SMART_KEY)) !== '0';
}

export async function setSmartImageOrder(db: SQLiteDatabase, on: boolean): Promise<void> {
  await setSetting(db, SMART_KEY, on ? '1' : '0');
}

async function buildCandidates(db: SQLiteDatabase, kind: ModelKind, opts: RunOptions): Promise<Candidate[]> {
  const prefs = await loadPrefs(db);
  let ids = opts.only ? [opts.only] : prefs.order[kind].filter((id) => prefs.enabled[id]);
  if (!opts.only && kind === 'image' && opts.topicGroup && (await getSmartImageOrder(db))) {
    // Kullanıcının en üste koyduğu model hep ilk denenir; akıllı sıralama yalnızca sonrakileri düzenler.
    if (ids.length > 1) ids = [ids[0], ...smartOrder(ids.slice(1), await getImageStats(db), opts.topicGroup)];
  }
  // Aylık harcama sınırına ulaşıldıysa ücretli modeller atlanır (yalnızca kullanıcının elle denediği tek model hariç).
  if (!opts.only && ids.some((id) => findProvider(id)?.paid)) {
    const limit = await spendLimitStatus(db).catch(() => null);
    if (limit?.blocked) ids = ids.filter((id) => !findProvider(id)?.paid);
  }
  if (opts.prefer?.length) ids = [...ids.filter((id) => opts.prefer!.includes(id)), ...ids.filter((id) => !opts.prefer!.includes(id))];
  if (opts.demote && ids.length > 1) ids = [...ids.filter((id) => id !== opts.demote), ...ids.filter((id) => id === opts.demote)];
  const out: Candidate[] = [];
  for (const id of ids) {
    const p = findProvider(id);
    const m = p && modelFor(p, kind);
    if (p && m) out.push({ providerId: p.id, providerName: p.name, modelId: m.id });
  }
  return out;
}

async function runWithBookkeeping<T>(
  db: SQLiteDatabase,
  kind: ModelKind,
  opts: RunOptions,
  call: (c: Candidate, keys: Record<string, string>) => Promise<T>,
): Promise<ChainResult<T>> {
  const candidates = await buildCandidates(db, kind, opts);
  const keyCache = new Map<string, Record<string, string>>();
  let usageMap: Map<string, StoredUsage> = await getAllUsage(db);
  const limits = await getUsageLimits(db);
  let spend = await getSpendRows(db).catch(() => [] as SpendRow[]);
  // Kullanıcının günlük sınırı varsa sayaçlar ve "kota doldu" o sınırla hesaplanır.
  const modelOf = (c: Candidate) => effectiveModel(modelFor(findProvider(c.providerId)!, kind)!, limits[c.providerId]);

  return runChain(candidates, {
    isConfigured: async (c) => {
      const p = findProvider(c.providerId)!;
      const keys = await getKeys(p);
      keyCache.set(c.providerId, keys);
      return isConfiguredWith(p, keys);
    },
    isAvailable: (c) =>
      limitedAvailability(modelFor(findProvider(c.providerId)!, kind)!, lookupUsage(usageMap, c.providerId, c.modelId), limits[c.providerId], spend, c.providerId, new Date()).status === 'ok',
    call: (c) => call(c, keyCache.get(c.providerId) ?? {}),
    onSuccess: async (c) => {
      const u = recordSuccess(modelOf(c), lookupUsage(usageMap, c.providerId, c.modelId), new Date());
      await saveUsage(db, c.providerId, c.modelId, u, { used: true, lastError: null });
      await recordSpend(db, { providerId: c.providerId, modelId: c.modelId, month: monthOf(new Date()), kind, ok: true, cost: callCost(findProvider(c.providerId), kind) }).catch(() => {});
      usageMap = await getAllUsage(db);
      spend = await getSpendRows(db).catch(() => spend);
    },
    onError: async (c, err) => {
      const prev = lookupUsage(usageMap, c.providerId, c.modelId);
      const m = modelOf(c);
      const now = new Date();
      // Sağlayıcıya ulaşan ama başarısız olan istek çoğu sağlayıcıda kotadan düşer; ağ ve anahtar hataları düşmez.
      const u =
        err.type === 'quota'
          ? recordQuotaError(m, prev, now, err.retryAfterSec)
          : err.type === 'network' || err.type === 'auth'
            ? normalizeUsage(m, prev, now)
            : recordSuccess(m, prev, now);
      await saveUsage(db, c.providerId, c.modelId, u, { lastError: `${err.type}: ${err.message}`.slice(0, 240) });
      // Anahtarı girilmemiş ya da bağlantı kurulamamış denemeler harcama sayılmaz.
      if (err.type !== 'not-configured' && err.type !== 'network') {
        await recordSpend(db, { providerId: c.providerId, modelId: c.modelId, month: monthOf(new Date()), kind, ok: false, cost: 0 }).catch(() => {});
      }
      usageMap = await getAllUsage(db);
    },
  });
}

export interface TextOutcome {
  text: string;
  model: string;
}

export function generateText(db: SQLiteDatabase, req: adapters.TextRequest, opts: RunOptions = {}): Promise<ChainResult<TextOutcome>> {
  return runWithBookkeeping(db, 'text', opts, (c, keys) => adapters.generateText(c.providerId, c.modelId, keys, req));
}

export interface ImageOutcome {
  fileName: string;
  attribution?: adapters.Attribution;
}

export function generateImage(db: SQLiteDatabase, req: adapters.ImageRequest, opts: RunOptions = {}): Promise<ChainResult<ImageOutcome>> {
  return runWithBookkeeping(db, 'image', opts, async (c, keys) => {
    const res = await adapters.generateImage(c.providerId, c.modelId, keys, req);
    const prefix = `ai-${c.providerId}`;
    const fileName =
      res.image.type === 'base64'
        ? await saveBase64Image(res.image.data, res.image.mimeType, prefix)
        : await downloadImage(res.image.url, prefix, res.image.headers);
    return { fileName, attribution: res.attribution };
  });
}

export type { Attempt };

/**
 * Sunucuda üretim için model sırası: kullanıcının sırası ve harcama sınırı uygulanmış adaylar, anahtarların sunucudaki
 * adlarıyla (anahtarın kendisi gönderilmez). Kotası dolmuş modeller sunucuda da kota hatası verir, sıradakine geçilir.
 */
export async function serverCandidates(db: SQLiteDatabase, kind: ModelKind): Promise<{ providerId: string; providerName: string; modelId: string; keyNames: Record<string, string>; required: string[]; cost: number }[]> {
  const { keyOwner, keyStoreName } = await import('@/lib/secrets');
  return (await buildCandidates(db, kind, {})).map((c) => {
    const p = findProvider(c.providerId)!;
    const keyNames: Record<string, string> = {};
    for (const f of p.keyFields) keyNames[f.id] = keyStoreName(keyOwner(p), f.id);
    return { ...c, keyNames, required: p.keyFields.filter((f) => !f.optional).map((f) => f.id), cost: callCost(p, kind) };
  });
}
