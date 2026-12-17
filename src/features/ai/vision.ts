import type { SQLiteDatabase } from 'expo-sqlite';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as adapters from '@/lib/ai/adapters';
import { requestJson } from '@/lib/ai/http';
import { buildRelevanceRequest, isAccepted, parseVerdict, type RelevanceTopic, type Verdict } from '@/lib/ai/relevance';
import { AiError } from '@/lib/ai/types';
import { mediaUri } from '@/lib/media';
import { getKeys, isConfiguredWith } from '@/lib/secrets';
import { recordSpend } from '@/db/aiRepository';
import { monthOf } from '@/lib/ai/spend';
import { findProvider, loadPrefs, modelFor } from './aiService';

/**
 * Görsel denetimi yapabilen ücretsiz modeller, deneme sırasıyla.
 * - Gemini: Flash-Lite'ın ücretsiz günlük payı Flash'tan çok daha yüksek; "-latest" adları Google'ın güncel modeline gider.
 * - OpenRouter: o an ücretsiz olan ve görüntü okuyabilen modeller listeden bulunur (liste sık değişir).
 * - Mistral (açıksa) ve Groq (görüntü okuyan modeli varsa).
 * Model adları değişebildiği için çalışmayan ad bu oturumda bir daha denenmez.
 */
const STATIC_MODELS: Record<string, (textModel?: string) => string[]> = {
  gemini: (m) => ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-flash-latest', ...(m ? [m] : [])],
  mistral: (m) => [m ?? 'mistral-small-latest'],
  groq: () => ['qwen/qwen3.6-27b', 'qwen/qwen3.8-27b'],
};
const ORDER = ['gemini', 'openrouter', 'mistral', 'groq'];

/** Bu oturumda çalışmadığı görülen modeller (adı yok / görüntü desteklemiyor). */
const deadModels = new Set<string>();
/** Kotası dolan modeller: tekrar denenebileceği an. */
const busyUntil = new Map<string, number>();

let openRouterCache: { list: string[]; at: number } | null = null;

/** OpenRouter'da o an ücretsiz ve görüntü okuyabilen modeller. */
async function openRouterVisionModels(apiKey: string): Promise<string[]> {
  if (openRouterCache && Date.now() - openRouterCache.at < 6 * 3600_000) return openRouterCache.list;
  const data = await requestJson('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${apiKey}` } });
  const rank = (id: string) => (/gemini|gemma/.test(id) ? 0 : /qwen|llama|mistral/.test(id) ? 1 : 2);
  const list: string[] = (data?.data ?? [])
    .filter((m: any) => typeof m?.id === 'string' && m.id.endsWith(':free'))
    .filter((m: any) => (m?.architecture?.input_modalities ?? []).includes('image'))
    .map((m: any) => m.id as string)
    .sort((a: string, b: string) => rank(a) - rank(b))
    .slice(0, 4);
  openRouterCache = { list, at: Date.now() };
  return list;
}

export interface Checker {
  providerId: string;
  providerName: string;
  models: string[];
  keys: Record<string, string>;
}

/** Açık ve anahtarı girilmiş denetleyiciler. */
export async function visionCheckers(db: SQLiteDatabase): Promise<Checker[]> {
  const prefs = await loadPrefs(db);
  const out: Checker[] = [];
  for (const id of ORDER) {
    const p = findProvider(id);
    if (!p || !prefs.enabled[p.id]) continue;
    const keys = await getKeys(p);
    if (!isConfiguredWith(p, keys)) continue;
    let models: string[] = [];
    if (id === 'openrouter') models = await openRouterVisionModels(keys.apiKey).catch(() => []);
    else models = STATIC_MODELS[id]?.(modelFor(p, 'text')?.id) ?? [];
    models = models.filter((m) => !deadModels.has(`${id}/${m}`));
    if (models.length > 0) out.push({ providerId: id, providerName: p.name, models, keys });
  }
  return out;
}

export type CheckResult =
  | { status: 'accepted'; verdict: Verdict; checker: string }
  | { status: 'rejected'; verdict: Verdict; checker: string }
  | { status: 'unavailable'; reason: 'no-checker' | 'all-failed'; message: string };

/** Denetim için görseli küçültür (istek boyutu ve kota için). */
async function shrink(fileName: string): Promise<{ base64: string; mimeType: string }> {
  const ctx = ImageManipulator.manipulate(mediaUri(fileName));
  ctx.resize({ width: 640 });
  const ref = await ctx.renderAsync();
  const res = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!res.base64) throw new AiError('empty', 'Görsel okunamadı');
  return { base64: res.base64, mimeType: 'image/jpeg' };
}

/**
 * Görsel konuyla uyumlu mu? Denetleyiciler ve modelleri sırayla denenir; biri karar verince sonuç döner.
 * Hiçbiri karar veremezse "unavailable": görsel KABUL EDİLMEZ (alakasız görsel riskine girilmez).
 */
export async function checkRelevance(db: SQLiteDatabase, fileName: string, topic: RelevanceTopic, checkers?: Checker[]): Promise<CheckResult> {
  const list = checkers ?? (await visionCheckers(db));
  if (list.length === 0) {
    return { status: 'unavailable', reason: 'no-checker', message: 'Görsel denetimi için Google Gemini (ya da OpenRouter) anahtarı gerekli.' };
  }
  let image: { base64: string; mimeType: string };
  try {
    image = await shrink(fileName);
  } catch {
    // Dosya okunamıyorsa görsel bozuktur; elenir.
    return { status: 'rejected', verdict: { fits: false, score: 0, problems: ['broken'], reason: 'Görsel dosyası açılamadı.' }, checker: '-' };
  }
  const req = buildRelevanceRequest(topic);
  let lastError = '';
  for (const c of list) {
    for (const model of c.models) {
      const id = `${c.providerId}/${model}`;
      if (deadModels.has(id) || (busyUntil.get(id) ?? 0) > Date.now()) continue;
      try {
        const text = await adapters.analyzeImage(c.providerId, model, c.keys, { ...req, imageBase64: image.base64, mimeType: image.mimeType });
        const verdict = parseVerdict(text);
        recordSpend(db, { providerId: c.providerId, modelId: model, month: monthOf(new Date()), kind: 'vision', ok: !!verdict, cost: 0 }).catch(() => {});
        if (!verdict) {
          lastError = `${c.providerName}: yanıt okunamadı`;
          continue;
        }
        return { status: isAccepted(verdict) ? 'accepted' : 'rejected', verdict, checker: c.providerName };
      } catch (e) {
        if (!(e instanceof AiError) || e.type !== 'network') {
          recordSpend(db, { providerId: c.providerId, modelId: model, month: monthOf(new Date()), kind: 'vision', ok: false, cost: 0 }).catch(() => {});
        }
        if (e instanceof AiError) {
          if (e.type === 'quota') busyUntil.set(id, Date.now() + (e.retryAfterSec ? e.retryAfterSec * 1000 : 30 * 60_000));
          else if (e.type === 'bad-request') deadModels.add(id);
          else if (e.type === 'auth') break; // Bu sağlayıcının anahtarı geçersiz; diğer modellerini deneme.
        }
        lastError = `${c.providerName}: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
  }
  return { status: 'unavailable', reason: 'all-failed', message: `Görsel denetimi şu an yapılamıyor (${lastError.slice(0, 120)}).` };
}

/** Sunucuda üretim için denetleyiciler (anahtarın kendisi değil, sunucudaki adı). */
export async function serverCheckers(db: SQLiteDatabase): Promise<{ providerId: string; providerName: string; models: string[]; keyNames: Record<string, string> }[]> {
  const { keyOwner, keyStoreName } = await import('@/lib/secrets');
  return (await visionCheckers(db)).map((c) => {
    const p = findProvider(c.providerId)!;
    const keyNames: Record<string, string> = {};
    for (const f of p.keyFields) keyNames[f.id] = keyStoreName(keyOwner(p), f.id);
    return { providerId: c.providerId, providerName: c.providerName, models: c.models, keyNames };
  });
}
