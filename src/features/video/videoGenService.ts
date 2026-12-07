import type { SQLiteDatabase } from 'expo-sqlite';
import { File } from 'expo-file-system';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { getSecret, setSecret } from '@/lib/secrets';
import { deleteMedia, makeVideoThumb, mediaUri, newMediaFile } from '@/lib/media';
import { sceneOf, type VideoScript } from '@/lib/video';
import {
  falBody,
  heygenBody,
  narrationOf,
  parseHeygenAvatars,
  parseHeygenVoices,
  parseVideoPrefs,
  parseVideoUrl,
  planVideo,
  speechSeconds,
  type HeygenAvatar,
  type HeygenVoice,
  type VideoModel,
  type VideoModelPrefs,
  type VideoVendor,
} from '@/lib/videoModels';
import { concatVideos, isVideoRenderAvailable } from '../../../modules/agently-video';

/**
 * Ücretli yapay zekâ video modelleri (fal.ai, HeyGen). Anahtarlar Keychain'de, ayarlar `video_models` ayarında.
 * Müşteri verisi gönderilmez: yalnızca senaryo (sahne tarifleri ve ekran yazıları).
 */

const PREFS_KEY = 'video_models';
const SECRET: Record<VideoVendor, string> = { fal: 'video_fal_key', heygen: 'video_heygen_key' };

export async function getVideoPrefs(db: SQLiteDatabase): Promise<VideoModelPrefs> {
  return parseVideoPrefs(await getSetting(db, PREFS_KEY));
}

export async function saveVideoPrefs(db: SQLiteDatabase, p: VideoModelPrefs): Promise<void> {
  await setSetting(db, PREFS_KEY, JSON.stringify(p));
}

export const getVideoKey = (v: VideoVendor) => getSecret(SECRET[v]);
export const setVideoKey = (v: VideoVendor, value: string) => setSecret(SECRET[v], value);

export async function vendorReady(): Promise<Record<VideoVendor, boolean>> {
  const [fal, heygen] = await Promise.all([getVideoKey('fal'), getVideoKey('heygen')]);
  return { fal: !!fal, heygen: !!heygen };
}

class VideoGenError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const POLL_MS = 5000;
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
  const name = vendor === 'fal' ? 'fal.ai' : 'HeyGen';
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
    const s = await fetch(q.status, { headers });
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
    const j = (await heygenGet(key, `/v1/video_status.get?video_id=${encodeURIComponent(id)}`)) as {
      data?: { status?: string; video_url?: string; error?: { message?: string } | string | null };
    };
    const d = j.data ?? {};
    if (d.status === 'completed' && d.video_url) return d.video_url;
    if (d.status === 'failed') throw new VideoGenError(`HeyGen: ${typeof d.error === 'string' ? d.error : d.error?.message ?? 'üretim başarısız'}`);
  }
}

/* ---------- Ortak ---------- */

async function download(url: string): Promise<string> {
  const out = newMediaFile('vid', 'mp4');
  await File.downloadFileAsync(url, new File(out.uri), { idempotent: true });
  return out.name;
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
  const plan = planVideo(m, script.shots.map(sceneOf), isVideoRenderAvailable());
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
  if (!key) throw new VideoGenError(`${m.vendor === 'fal' ? 'fal.ai' : 'HeyGen'} anahtarı yok. İçerik > Video modelleri ekranından ekleyin.`);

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
    return { fileName, thumbFile: await makeVideoThumb(fileName), seconds, estimatedCost: Math.round(seconds * m.pricePerSec * 100) / 100, modelName: m.name };
  }

  const canJoin = isVideoRenderAvailable();
  const plan = planVideo(m, script.shots.map(sceneOf), canJoin);
  const parts: string[] = [];
  try {
    // Parçalar aynı anda üretilir (sıra korunur).
    let done = 0;
    onStep?.({ phase: 'part', index: 0, total: plan.parts.length });
    const urls = await Promise.all(
      plan.parts.map((p) =>
        falRun(key, m.endpoint!, falBody(m, p.prompt, p.seconds), isCancelled).then((u) => {
          onStep?.({ phase: 'part', index: ++done, total: plan.parts.length });
          return u;
        }),
      ),
    );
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
    return { fileName, thumbFile: await makeVideoThumb(fileName), seconds: plan.totalSeconds, estimatedCost: plan.estimatedCost, modelName: m.name };
  } finally {
    deleteMedia(parts); // Hata olursa yarım kalan parçalar silinir.
  }
}

/** Anahtarı denemek için ucuz bir çağrı (HeyGen: ses listesi; fal: kuyruk durumu sorgusu). */
export async function testVideoKey(vendor: VideoVendor, key: string): Promise<{ ok: true } | { ok: false; message: string }> {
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
