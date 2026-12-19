import type { SQLiteDatabase } from 'expo-sqlite';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { getKeys, getSecret, setSecret } from '@/lib/secrets';
import { findProvider } from '@/features/ai/aiService';
import { monthOf } from '@/lib/ai/spend';
import { loadUsdTry } from '@/features/ai/fx';
import { formatTry } from '@/lib/fx';
import { deleteMedia, makeVideoThumb, mediaUri, downloadToMedia, newMediaFile } from '@/lib/media';
import { sceneOf, type VideoScript } from '@/lib/video';
import {
  falBody,
  heygenBody,
  narrationOf,
  parseHeygenAvatars,
  parseHeygenVoices,
  parseVideoPrefs,
  parseVideoUsage,
  parseVideoUrl,
  planVideo,
  speechSeconds,
  type HeygenAvatar,
  type HeygenVoice,
  type VideoModel,
  type VideoModelPrefs,
  type VideoUsage,
  type VideoVendor,
  VENDOR_NAMES,
  videoBudgetCheck,
} from '@/lib/videoModels';
import { concatVideos, isConcatAvailable } from '../../../modules/agently-video';

/**
 * Ücretli yapay zekâ video modelleri (fal.ai, HeyGen). Anahtarlar Keychain'de, ayarlar `video_models` ayarında.
 * Müşteri verisi gönderilmez: yalnızca senaryo (sahne tarifleri ve ekran yazıları).
 */

const PREFS_KEY = 'video_models';
const SECRET: Record<'fal' | 'heygen', string> = { fal: 'video_fal_key', heygen: 'video_heygen_key' };
const USAGE_KEY = 'video_usage';

export async function getVideoPrefs(db: SQLiteDatabase): Promise<VideoModelPrefs> {
  return parseVideoPrefs(await getSetting(db, PREFS_KEY));
}

export async function saveVideoPrefs(db: SQLiteDatabase, p: VideoModelPrefs): Promise<void> {
  await setSetting(db, PREFS_KEY, JSON.stringify({ ...p, known: true }));
}

/** Yapay zekâ (görsel/metin) hizmetinde kayıtlı anahtar: ortak hesaplar tekrar girilmesin. */
async function providerKey(providerId: string): Promise<string | null> {
  const p = findProvider(providerId);
  if (!p) return null;
  return (await getKeys(p).catch(() => ({}) as Record<string, string>)).apiKey?.trim() || null;
}

/**
 * Video anahtarı. Zhipu: görseldeki Zhipu CogView anahtarı. fal.ai: video için ayrı girilmediyse görseldeki fal.ai anahtarı.
 */
export async function getVideoKey(v: VideoVendor): Promise<string | null> {
  if (v === 'zhipu') return providerKey('zhipu-cogview');
  const own = await getSecret(SECRET[v]).catch(() => null);
  if (own) return own;
  return v === 'fal' ? providerKey('fal') : null;
}
/** Bu satır yalnızca video ekranında girilen anahtar mı (görselden gelen ortak anahtar değil)? */
export const hasOwnVideoKey = async (v: 'fal' | 'heygen') => !!(await getSecret(SECRET[v]).catch(() => null));
export const setVideoKey = (v: 'fal' | 'heygen', value: string) => setSecret(SECRET[v], value);

export async function vendorReady(): Promise<Record<VideoVendor, boolean>> {
  const [fal, heygen, zhipu] = await Promise.all([getVideoKey('fal'), getVideoKey('heygen'), getVideoKey('zhipu')]);
  return { fal: !!fal, heygen: !!heygen, zhipu: !!zhipu };
}

export async function getVideoUsage(db: SQLiteDatabase): Promise<VideoUsage> {
  return parseVideoUsage(await getSetting(db, USAGE_KEY).catch(() => null), monthOf(new Date()));
}

async function recordVideoUsage(db: SQLiteDatabase, cost: number): Promise<void> {
  const u = await getVideoUsage(db);
  await setSetting(db, USAGE_KEY, JSON.stringify({ month: u.month, count: u.count + 1, cost: Math.round((u.cost + cost) * 100) / 100 }));
}

class VideoGenError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const POLL_MS = 5000;

/**
 * Durum sorgusu: anlık bağlantı kopması (ör. telefonda ağ değişimi) ücreti ödenmiş işi düşürmesin; ağ hatasında
 * null döner ve sonraki turda yeniden sorulur.
 */
async function pollFetch(url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetch(url, init);
  } catch {
    return null;
  }
}
const TIMEOUT_MS = 15 * 60_000;

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const j = JSON.parse(text);
    const d = j.detail ?? j.error ?? j.message;
    if (typeof d === 'string') return d;
    if (Array.isArray(d)) return d.map((x) => x?.msg ?? JSON.stringify(x)).join('; ');
    if (d && typeof d === 'object') return String(d.message ?? JSON.stringify(d));
  } catch {
    // düz metin
  }
  return text.slice(0, 200) || `HTTP ${res.status}`;
}

function vendorError(vendor: VideoVendor, status: number, detail: string): VideoGenError {
  const name = VENDOR_NAMES[vendor];
  if (status === 401 || status === 403) return new VideoGenError(`${name} anahtarı geçersiz ya da yetkisiz. İçerik > Video modelleri ekranından kontrol edin.`);
  if (status === 402 || /balance|credit|insufficient|payment|quota/i.test(detail)) return new VideoGenError(`${name} hesabında yeterli bakiye/kredi yok. Hesabınıza bakiye yükleyin.`);
  return new VideoGenError(`${name}: ${detail}`);
}

/* ---------- fal.ai ---------- */

async function falSubmit(key: string, endpoint: string, body: Record<string, unknown>): Promise<{ status: string; response: string }> {
  const headers = { Authorization: `Key ${key}`, 'Content-Type': 'application/json' };
  let res = await fetch(`https://queue.fal.run/${endpoint}`, { method: 'POST', headers, body: JSON.stringify(body) });
  // Model bir alanı (süre, oran) kabul etmezse yalnızca istemle bir kez daha denenir.
  if (res.status === 422) res = await fetch(`https://queue.fal.run/${endpoint}`, { method: 'POST', headers, body: JSON.stringify({ prompt: body.prompt }) });
  if (!res.ok) throw vendorError('fal', res.status, await readError(res));
  const j = (await res.json()) as { status_url?: string; response_url?: string; request_id?: string };
  const base = `https://queue.fal.run/${endpoint.split('/').slice(0, 2).join('/')}/requests/${j.request_id}`;
  return { status: j.status_url ?? `${base}/status`, response: j.response_url ?? base };
}

async function falRun(key: string, endpoint: string, body: Record<string, unknown>, isCancelled: () => boolean): Promise<string> {
  const q = await falSubmit(key, endpoint, body);
  const headers = { Authorization: `Key ${key}` };
  const start = Date.now();
  for (;;) {
    if (isCancelled()) throw new VideoGenError('İptal edildi.');
    if (Date.now() - start > TIMEOUT_MS) throw new VideoGenError('Video üretimi 15 dakikada bitmedi. Daha sonra yeniden deneyin.');
    await sleep(POLL_MS);
    const s = await pollFetch(q.status, { headers });
    if (!s) continue;
    if (!s.ok) {
      if (s.status >= 500) continue;
      throw vendorError('fal', s.status, await readError(s));
    }
    const st = (await s.json()) as { status?: string; error?: string };
    if (st.status === 'COMPLETED') break;
    if (st.status === 'FAILED' || st.status === 'ERROR' || st.error) throw new VideoGenError(`fal.ai: ${st.error ?? 'üretim başarısız'}`);
  }
  const r = await fetch(q.response, { headers });
  if (!r.ok) throw vendorError('fal', r.status, await readError(r));
  const url = parseVideoUrl(await r.json());
  if (!url) throw new VideoGenError('fal.ai yanıtında video bulunamadı.');
  return url;
}

/* ---------- Zhipu CogVideoX-Flash (ücretsiz) ---------- */

const ZHIPU = 'https://open.bigmodel.cn/api/paas/v4';

async function zhipuRun(key: string, prompt: string, seconds: number, isCancelled: () => boolean): Promise<string> {
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const full = { model: 'cogvideox-flash', prompt: prompt.slice(0, 1500), size: '1080x1920', duration: seconds >= 8 ? 10 : 5, fps: 30, quality: 'quality', with_audio: false };
  let res = await fetch(`${ZHIPU}/videos/generations`, { method: 'POST', headers, body: JSON.stringify(full) });
  // Model bir alanı kabul etmezse yalnızca istemle bir kez daha denenir.
  if (res.status === 400) res = await fetch(`${ZHIPU}/videos/generations`, { method: 'POST', headers, body: JSON.stringify({ model: full.model, prompt: full.prompt }) });
  if (!res.ok) throw vendorError('zhipu', res.status, await readError(res));
  const id = ((await res.json()) as { id?: string }).id;
  if (!id) throw new VideoGenError('Zhipu görev kimliği dönmedi.');
  const start = Date.now();
  for (;;) {
    if (isCancelled()) throw new VideoGenError('İptal edildi.');
    if (Date.now() - start > TIMEOUT_MS) throw new VideoGenError('Zhipu videosu 15 dakikada bitmedi. Daha sonra yeniden deneyin.');
    await sleep(POLL_MS);
    const r = await pollFetch(`${ZHIPU}/async-result/${encodeURIComponent(id)}`, { headers });
    if (!r) continue;
    if (!r.ok) {
      if (r.status >= 500) continue;
      throw vendorError('zhipu', r.status, await readError(r));
    }
    const j = (await r.json()) as { task_status?: string; video_result?: { url?: string }[] };
    if (j.task_status === 'SUCCESS') {
      const url = j.video_result?.[0]?.url;
      if (!url) throw new VideoGenError('Zhipu yanıtında video bulunamadı.');
      return url;
    }
    if (j.task_status === 'FAIL') throw new VideoGenError('Zhipu videoyu üretemedi. İstemi sadeleştirip yeniden deneyin.');
  }
}

/* ---------- HeyGen ---------- */

const HEYGEN = 'https://api.heygen.com';

async function heygenGet(key: string, path: string): Promise<unknown> {
  const res = await fetch(`${HEYGEN}${path}`, { headers: { 'X-Api-Key': key, Accept: 'application/json' } });
  if (!res.ok) throw vendorError('heygen', res.status, await readError(res));
  return res.json();
}

export async function loadHeygenChoices(): Promise<{ avatars: HeygenAvatar[]; voices: HeygenVoice[] }> {
  const key = await getVideoKey('heygen');
  if (!key) throw new VideoGenError('Önce HeyGen anahtarını kaydedin.');
  const [a, v] = await Promise.all([heygenGet(key, '/v2/avatars'), heygenGet(key, '/v2/voices')]);
  return { avatars: parseHeygenAvatars(a), voices: parseHeygenVoices(v) };
}

async function heygenRun(key: string, body: Record<string, unknown>, isCancelled: () => boolean): Promise<string> {
  const res = await fetch(`${HEYGEN}/v2/video/generate`, {
    method: 'POST',
    headers: { 'X-Api-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw vendorError('heygen', res.status, await readError(res));
  const id = ((await res.json()) as { data?: { video_id?: string } }).data?.video_id;
  if (!id) throw new VideoGenError('HeyGen video kimliği dönmedi.');
  const start = Date.now();
  for (;;) {
    if (isCancelled()) throw new VideoGenError('İptal edildi.');
    if (Date.now() - start > TIMEOUT_MS) throw new VideoGenError('HeyGen videosu 15 dakikada bitmedi. HeyGen panelinden kontrol edin.');
    await sleep(POLL_MS);
    let j: { data?: { status?: string; video_url?: string; error?: { message?: string } | string | null } };
    try {
      j = (await heygenGet(key, `/v1/video_status.get?video_id=${encodeURIComponent(id)}`)) as typeof j;
    } catch (e) {
      if (e instanceof VideoGenError) throw e;
      continue; // Anlık bağlantı hatası: sonraki turda yeniden sorulur.
    }
    const d = j.data ?? {};
    if (d.status === 'completed' && d.video_url) return d.video_url;
    if (d.status === 'failed') throw new VideoGenError(`HeyGen: ${typeof d.error === 'string' ? d.error : d.error?.message ?? 'üretim başarısız'}`);
  }
}

/* ---------- Ortak ---------- */

async function download(url: string): Promise<string> {
  return downloadToMedia(url, newMediaFile('vid', 'mp4').name);
}

export type GenStep = { phase: 'part'; index: number; total: number } | { phase: 'join' } | { phase: 'download' };

export interface GeneratedVideo {
  fileName: string;
  thumbFile: string | null;
  seconds: number;
  estimatedCost: number;
  modelName: string;
}

/** Ücret tahmini (onay için): seçilen modele ve birleştirme olanağına göre. */
export async function estimateVideo(db: SQLiteDatabase, m: VideoModel, script: VideoScript): Promise<{ seconds: number; cost: number; parts: number }> {
  if (m.vendor === 'heygen') {
    const agency = (await getProfile(db).catch(() => null))?.title ?? '';
    const s = speechSeconds(narrationOf(script, agency));
    return { seconds: s, cost: Math.round(s * m.pricePerSec * 100) / 100, parts: 1 };
  }
  const plan = planVideo(m, script.shots.map(sceneOf), isConcatAvailable());
  return { seconds: plan.totalSeconds, cost: plan.estimatedCost, parts: plan.parts.length };
}

/**
 * Seçilen modelle video üretir. Birleştirme modülü varsa (TestFlight) her sahne ayrı parça üretilip tek videoda
 * birleştirilir; yoksa tek parça çok sahneli video istenir.
 */
export async function generateModelVideo(
  db: SQLiteDatabase,
  m: VideoModel,
  script: VideoScript,
  onStep?: (s: GenStep) => void,
  isCancelled: () => boolean = () => false,
): Promise<GeneratedVideo> {
  const key = await getVideoKey(m.vendor);
  if (!key) {
    throw new VideoGenError(
      m.vendor === 'zhipu'
        ? 'Zhipu anahtarı yok. Ayarlar > Yapay zekâ modelleri > Görsel > Zhipu CogView bölümünden ekleyin (ücretsiz).'
        : `${VENDOR_NAMES[m.vendor]} anahtarı yok. İçerik > Video modelleri ekranından ekleyin.`,
    );
  }
  const prefsNow = await getVideoPrefs(db);
  const usage = await getVideoUsage(db);
  if (m.pricePerSec > 0 && prefsNow.monthlyMax !== null && usage.count >= prefsNow.monthlyMax) {
    throw new VideoGenError(`Bu ay ücretli video sınırına ulaşıldı (${usage.count}/${prefsNow.monthlyMax}). Sınırı Video modelleri ekranından değiştirebilirsiniz.`);
  }
  if (m.pricePerSec > 0) {
    const est = await estimateVideo(db, m, script);
    const fx = await loadUsdTry(db).catch(() => null);
    const b = videoBudgetCheck(usage.cost, est.cost, fx?.rate ?? null, prefsNow.monthlyBudgetTry);
    if (!b.ok) {
      throw new VideoGenError(
        b.reason === 'no-rate'
          ? 'Dolar kuru alınamadığı için aylık harcama sınırı denetlenemedi; güvenlik için ücretli video üretilmedi. İnternet bağlantısını kontrol edip yeniden deneyin.'
          : `Aylık ücretli video harcama sınırı (${formatTry(prefsNow.monthlyBudgetTry ?? 0)}) aşılacağı için üretilmedi. Bu ay harcanan: ${formatTry(b.spentTry ?? 0)}, bu video: ${formatTry(b.estimateTry ?? 0)}. Sınırı Video modelleri ekranından değiştirebilirsiniz.`,
      );
    }
  }

  if (m.vendor === 'heygen') {
    const prefs = await getVideoPrefs(db);
    if (!prefs.heygen.avatarId || !prefs.heygen.voiceId) throw new VideoGenError('HeyGen için avatar ve Türkçe ses seçin (İçerik > Video modelleri).');
    const agency = (await getProfile(db).catch(() => null))?.title ?? '';
    const text = narrationOf(script, agency);
    onStep?.({ phase: 'part', index: 1, total: 1 });
    const url = await heygenRun(key, heygenBody(prefs.heygen.avatarId, prefs.heygen.voiceId, text), isCancelled);
    onStep?.({ phase: 'download' });
    const fileName = await download(url);
    const seconds = speechSeconds(text);
    await recordVideoUsage(db, Math.round(seconds * m.pricePerSec * 100) / 100);
    return { fileName, thumbFile: await makeVideoThumb(fileName), seconds, estimatedCost: Math.round(seconds * m.pricePerSec * 100) / 100, modelName: m.name };
  }

  const canJoin = isConcatAvailable();
  const plan = planVideo(m, script.shots.map(sceneOf), canJoin);
  const parts: string[] = [];
  try {
    let done = 0;
    onStep?.({ phase: 'part', index: 0, total: plan.parts.length });
    let urls: string[];
    if (m.vendor === 'zhipu') {
      // Ücretsiz modelde eşzamanlı istek sınırı düşük: parçalar sırayla üretilir.
      urls = [];
      for (const p of plan.parts) {
        urls.push(await zhipuRun(key, p.prompt, p.seconds, isCancelled));
        onStep?.({ phase: 'part', index: ++done, total: plan.parts.length });
      }
    } else {
      // Parçalar aynı anda üretilir (sıra korunur). Biri başarısız olursa diğerlerinin sorgusu da durur.
      let failed = false;
      const stop = () => failed || isCancelled();
      urls = await Promise.all(
        plan.parts.map((p) =>
          falRun(key, m.endpoint!, falBody(m, p.prompt, p.seconds), stop).then(
            (u) => {
              onStep?.({ phase: 'part', index: ++done, total: plan.parts.length });
              return u;
            },
            (e) => {
              failed = true;
              throw e;
            },
          ),
        ),
      );
    }
    onStep?.({ phase: 'download' });
    for (const u of urls) parts.push(await download(u));
    let fileName = parts[0];
    if (parts.length > 1) {
      onStep?.({ phase: 'join' });
      const out = newMediaFile('vid', 'mp4');
      await concatVideos(parts.map(mediaUri), out.uri);
      fileName = out.name;
      deleteMedia(parts);
    }
    parts.length = 0;
    if (m.pricePerSec > 0) await recordVideoUsage(db, plan.estimatedCost);
    return { fileName, thumbFile: await makeVideoThumb(fileName), seconds: plan.totalSeconds, estimatedCost: plan.estimatedCost, modelName: m.name };
  } finally {
    deleteMedia(parts); // Hata olursa yarım kalan parçalar silinir.
  }
}

/** Anahtarı denemek için ucuz bir çağrı (HeyGen: ses listesi; fal: kuyruk durumu sorgusu). */
export async function testVideoKey(vendor: 'fal' | 'heygen', key: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    if (vendor === 'heygen') {
      await heygenGet(key, '/v2/voices');
      return { ok: true };
    }
    // Var olmayan bir isteğin durumu: anahtar geçersizse 401/403, geçerliyse 404/422 döner.
    const res = await fetch('https://queue.fal.run/fal-ai/wan/requests/00000000-0000-0000-0000-000000000000/status', { headers: { Authorization: `Key ${key}` } });
    if (res.status === 401 || res.status === 403) return { ok: false, message: 'fal.ai anahtarı geçersiz.' };
    return { ok: true };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
