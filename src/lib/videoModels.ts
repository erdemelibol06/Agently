/**
 * Yapay zekâ video modelleri (ücretli, isteğe bağlı). Saf mantık: model listesi, istek gövdeleri, süre ve ücret tahmini.
 * Ağ çağrıları features/video/videoGenService içinde.
 *
 * - fal.ai: tek anahtarla birçok model (Kling, Seedance, Wan, MiniMax, LTX, Sora 2, Veo 3.1). Kuyruk API'si:
 *   POST https://queue.fal.run/<uç nokta> → status_url / response_url.
 * - HeyGen: konuşan avatar (senaryoyu Türkçe seslendirir).
 *
 * Fiyatlar 720p için yaklaşık değerlerdir (Aralık 2026 karşılaştırma siteleri); gerçek ücret sağlayıcının güncel fiyatıdır.
 */

import type { VideoScript } from './video';

export type VideoVendor = 'fal' | 'heygen' | 'zhipu';

export const VENDOR_NAMES: Record<VideoVendor, string> = { fal: 'fal.ai', heygen: 'HeyGen', zhipu: 'Zhipu' };

export interface VideoModel {
  id: string;
  vendor: VideoVendor;
  name: string;
  /** Kısa açıklama (ne için iyi). */
  note: string;
  /** fal uç noktası. */
  endpoint?: string;
  /** Yaklaşık ücret ($/sn, 720p). */
  pricePerSec: number;
  /** İzin verilen süreler (sn); ya da aralık. */
  durations: number[] | { min: number; max: number };
  /** Süre alanının biçimi: "5" ya da "5s" (Veo). */
  durationFormat?: 'plain' | 'suffix';
  /** Çözünürlük alanı gönderilsin mi. */
  resolution?: boolean;
  /** Ses üretimi alanı (varsa kapatılır; müzik/seslendirme elle eklenir). */
  audioField?: string;
}

export const VIDEO_MODELS: VideoModel[] = [
  {
    id: 'cogvideox-flash',
    vendor: 'zhipu',
    name: 'CogVideoX-Flash (ücretsiz)',
    note: 'Zhipu’nun ücretsiz video modeli; kalite ücretli modellerin gerisinde. Anahtar, görseldeki Zhipu CogView anahtarıyla ortak.',
    pricePerSec: 0,
    durations: [5, 10],
  },
  {
    id: 'wan-2.7',
    vendor: 'fal',
    name: 'Wan 2.7',
    note: 'Uygun fiyatlı; günlük kısa videolar için iyi.',
    endpoint: 'fal-ai/wan/v2.7/text-to-video',
    pricePerSec: 0.05,
    durations: { min: 2, max: 15 },
  },
  {
    id: 'minimax-h3-turbo',
    vendor: 'fal',
    name: 'MiniMax H3 Max Turbo (Hailuo)',
    note: 'Çok ucuz ve hızlı; taslak ve sosyal medya için.',
    endpoint: 'minimax/h3-max-turbo/text-to-video',
    pricePerSec: 0.03,
    durations: [6, 10],
  },
  {
    id: 'ltx-2.3',
    vendor: 'fal',
    name: 'LTX 2.3',
    note: 'Ucuz ve hızlı; sade sahneler.',
    endpoint: 'fal-ai/ltx-2.3/text-to-video',
    pricePerSec: 0.04,
    durations: [6, 8, 10],
  },
  {
    id: 'kling-3-std',
    vendor: 'fal',
    name: 'Kling 3.0 Standard',
    note: 'Fiyat/performans: gerçekçi insan ve araç hareketleri.',
    endpoint: 'fal-ai/kling-video/v3/standard/text-to-video',
    pricePerSec: 0.084,
    durations: { min: 3, max: 15 },
  },
  {
    id: 'seedance-2-fast',
    vendor: 'fal',
    name: 'Seedance 2.0 Fast',
    note: 'Sinematik görüntü, çok sahneli anlatımda başarılı; hızlı.',
    endpoint: 'bytedance/seedance-2.0/fast/text-to-video',
    pricePerSec: 0.1,
    durations: { min: 4, max: 15 },
  },
  {
    id: 'sora-2',
    vendor: 'fal',
    name: 'OpenAI Sora 2',
    note: 'Fizik ve hikâye anlatımı güçlü.',
    endpoint: 'fal-ai/sora-2/text-to-video',
    pricePerSec: 0.1,
    durations: [4, 8, 12],
  },
  {
    id: 'kling-4',
    vendor: 'fal',
    name: 'Kling 4.0',
    note: 'Üst kalite, 30 saniyeye kadar tek parça.',
    endpoint: 'kling/v4/text-to-video',
    pricePerSec: 0.13,
    durations: { min: 3, max: 30 },
    resolution: true,
  },
  {
    id: 'seedance-2.5',
    vendor: 'fal',
    name: 'Seedance 2.5',
    note: 'En yeni Seedance; 30 saniyeye kadar, yüksek kalite.',
    endpoint: 'bytedance/seedance-2.5/us/text-to-video',
    pricePerSec: 0.23,
    durations: { min: 4, max: 30 },
  },
  {
    id: 'veo-3.1',
    vendor: 'fal',
    name: 'Google Veo 3.1',
    note: 'Google\'ın video modeli; en yüksek kalite, pahalı.',
    endpoint: 'fal-ai/veo3.1',
    pricePerSec: 0.4,
    durations: [4, 6, 8],
    durationFormat: 'suffix',
    resolution: true,
    audioField: 'generate_audio',
  },
  {
    id: 'heygen-avatar',
    vendor: 'heygen',
    name: 'HeyGen konuşan avatar',
    note: 'Bir sunucu (avatar) senaryoyu Türkçe seslendirir; bilgi videoları için.',
    pricePerSec: 0.05,
    durations: { min: 5, max: 120 },
  },
];

export const findVideoModel = (id: string | null | undefined) => VIDEO_MODELS.find((m) => m.id === id);

/** İstenen süreye en yakın izin verilen süre. */
export function pickDuration(m: Pick<VideoModel, 'durations'>, wanted: number): number {
  if (Array.isArray(m.durations)) {
    return m.durations.reduce((best, d) => (Math.abs(d - wanted) < Math.abs(best - wanted) ? d : best), m.durations[0]);
  }
  return Math.min(m.durations.max, Math.max(m.durations.min, Math.round(wanted)));
}

export const maxDuration = (m: Pick<VideoModel, 'durations'>) => (Array.isArray(m.durations) ? Math.max(...m.durations) : m.durations.max);

/** fal kuyruğuna gönderilecek gövde. Süre metin olarak gider (sayı alanları da metni kabul eder). */
export function falBody(m: VideoModel, prompt: string, seconds: number): Record<string, unknown> {
  const d = pickDuration(m, seconds);
  const body: Record<string, unknown> = {
    prompt,
    aspect_ratio: '9:16',
    duration: m.durationFormat === 'suffix' ? `${d}s` : String(d),
  };
  if (m.resolution) body.resolution = '720p';
  if (m.audioField) body[m.audioField] = false;
  return body;
}

/** Sonuçtan video adresi: çoğu modelde `video.url`; değilse ilk .mp4 adresi. */
export function parseVideoUrl(json: unknown): string | null {
  const o = json as { video?: { url?: unknown }; videos?: { url?: unknown }[] } | null;
  if (o && typeof o.video?.url === 'string') return o.video.url;
  if (o && Array.isArray(o.videos) && typeof o.videos[0]?.url === 'string') return o.videos[0].url;
  let found: string | null = null;
  const walk = (v: unknown) => {
    if (found) return;
    if (typeof v === 'string' && /^https?:\/\/\S+\.(mp4|mov|webm)(\?|$)/i.test(v)) found = v;
    else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach(walk);
  };
  walk(json);
  return found;
}

const STYLE =
  'Vertical 9:16, photorealistic, natural light, smooth cinematic camera movement, people seen from behind or with faces out of focus, no text, no captions, no logos, no watermarks.';

/** Her sahne için ayrı parça istemi. */
export function shotPrompt(scene: string): string {
  return `${scene.replace(/[.\s]+$/, '')}. ${STYLE}`;
}

/** Tüm senaryo tek parça (çok sahneli) video istemi. */
export function multiShotPrompt(scenes: string[]): string {
  return `A short vertical social media video in ${scenes.length} consecutive shots with smooth cuts. ${scenes
    .map((s, i) => `Shot ${i + 1}: ${s.replace(/[.\s]+$/, '')}.`)
    .join(' ')} ${STYLE}`;
}

/** HeyGen seslendirme metni: açılış, sahne yazıları ve kapanış. */
export function narrationOf(script: VideoScript, agencyName = ''): string {
  const cta = agencyName && !script.cta.includes(agencyName) ? `${script.cta} ${agencyName}.` : script.cta;
  return [script.hook, ...script.shots.map((s) => s.text), cta]
    .map((s) => s.trim().replace(/…$/, '').replace(/([^.!?])$/, '$1.'))
    .join(' ');
}

/** Konuşma süresi tahmini (Türkçe ~2,3 kelime/sn). */
export const speechSeconds = (text: string) => Math.max(5, Math.round(text.split(/\s+/).filter(Boolean).length / 2.3));

export interface VideoPlan {
  /** Her parça için istem ve süre. */
  parts: { prompt: string; seconds: number }[];
  totalSeconds: number;
  estimatedCost: number;
}

/**
 * Üretim planı: `split` true ise her sahne ayrı parça (sonra birleştirilir), değilse tek parça çok sahneli video
 * (modelin en uzun süresine kadar).
 */
export function planVideo(m: VideoModel, scenes: string[], split: boolean, perShot = 5): VideoPlan {
  const parts = split
    ? scenes.map((s) => ({ prompt: shotPrompt(s), seconds: pickDuration(m, perShot) }))
    : [{ prompt: multiShotPrompt(scenes), seconds: pickDuration(m, Math.min(maxDuration(m), scenes.length * perShot)) }];
  const totalSeconds = parts.reduce((n, p) => n + p.seconds, 0);
  return { parts, totalSeconds, estimatedCost: Math.round(totalSeconds * m.pricePerSec * 100) / 100 };
}

export const costLabel = (usd: number) => `≈ ${usd.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;

/* ---------- HeyGen ---------- */

export function heygenBody(avatarId: string, voiceId: string, text: string): Record<string, unknown> {
  return {
    video_inputs: [
      {
        character: { type: 'avatar', avatar_id: avatarId, avatar_style: 'normal' },
        voice: { type: 'text', input_text: text, voice_id: voiceId },
      },
    ],
    dimension: { width: 720, height: 1280 },
  };
}

export interface HeygenVoice {
  id: string;
  name: string;
  language: string;
  gender: string;
}

export interface HeygenAvatar {
  id: string;
  name: string;
  preview: string | null;
}

export function parseHeygenVoices(json: unknown): HeygenVoice[] {
  const list = ((json as { data?: { voices?: unknown[] } })?.data?.voices ?? []) as Record<string, unknown>[];
  return list
    .map((v) => ({ id: String(v.voice_id ?? ''), name: String(v.name ?? v.display_name ?? ''), language: String(v.language ?? ''), gender: String(v.gender ?? '') }))
    .filter((v) => v.id);
}

export const turkishVoices = (list: HeygenVoice[]) => list.filter((v) => /turk|türk|tr-tr/i.test(v.language));

export function parseHeygenAvatars(json: unknown): HeygenAvatar[] {
  const list = ((json as { data?: { avatars?: unknown[] } })?.data?.avatars ?? []) as Record<string, unknown>[];
  return list
    .map((a) => ({ id: String(a.avatar_id ?? ''), name: String(a.avatar_name ?? ''), preview: typeof a.preview_image_url === 'string' ? a.preview_image_url : null }))
    .filter((a) => a.id);
}

/* ---------- Ayarlar ---------- */

export interface VideoModelPrefs {
  /** Video hazırla ekranında gösterilecek modeller. */
  enabled: string[];
  /** Varsayılan model. */
  selected: string | null;
  heygen: { avatarId: string; avatarName: string; voiceId: string; voiceName: string };
  /** Ayda en fazla kaç ücretli video (null = sınır yok; her videodan önce yine onay istenir). */
  monthlyMax: number | null;
  /** Ayda en fazla ücretli video harcaması (TL; null = sınır yok). Dolar ücretleri güncel kurla çevrilir. */
  monthlyBudgetTry: number | null;
}

/** Bu ay üretilen ücretli videolar (adet ve tahmini ücret). */
export interface VideoUsage {
  month: string;
  count: number;
  cost: number;
}

export function parseVideoUsage(raw: string | null | undefined, month: string): VideoUsage {
  try {
    const j = raw ? JSON.parse(raw) : null;
    if (j?.month === month) return { month, count: Number(j.count) || 0, cost: Number(j.cost) || 0 };
  } catch {
    // boş say
  }
  return { month, count: 0, cost: 0 };
}

/** Ücretli video sınırı doldu mu? Ücretsiz modeller sayılmaz. */
export const videoLimitReached = (m: Pick<VideoModel, 'pricePerSec'>, prefs: Pick<VideoModelPrefs, 'monthlyMax'>, u: VideoUsage) =>
  m.pricePerSec > 0 && prefs.monthlyMax !== null && u.count >= prefs.monthlyMax;

export const DEFAULT_VIDEO_PREFS: VideoModelPrefs = {
  enabled: ['cogvideox-flash', 'wan-2.7', 'kling-3-std', 'seedance-2-fast', 'heygen-avatar'],
  selected: 'wan-2.7',
  heygen: { avatarId: '', avatarName: '', voiceId: '', voiceName: '' },
  monthlyMax: 10,
  monthlyBudgetTry: 250,
};

/**
 * Aylık TL harcama sınırı: bu ayki harcama + bu videonun tahmini ücreti sınırı aşıyor mu?
 * `rate`: USD/TL kuru (yoksa null: güvenli tarafta kalınır, ücretli video üretilmez).
 */
export function videoBudgetCheck(
  usageUsd: number,
  estimateUsd: number,
  rate: number | null,
  budgetTry: number | null,
): { ok: boolean; spentTry: number | null; estimateTry: number | null; remainingTry: number | null; reason?: 'no-rate' | 'over' } {
  if (budgetTry === null) return { ok: true, spentTry: rate ? usageUsd * rate : null, estimateTry: rate ? estimateUsd * rate : null, remainingTry: null };
  if (!rate) return { ok: false, spentTry: null, estimateTry: null, remainingTry: null, reason: 'no-rate' };
  const spentTry = Math.round(usageUsd * rate * 100) / 100;
  const estimateTry = Math.round(estimateUsd * rate * 100) / 100;
  const remainingTry = Math.max(0, Math.round((budgetTry - spentTry) * 100) / 100);
  return estimateTry <= budgetTry - spentTry ? { ok: true, spentTry, estimateTry, remainingTry } : { ok: false, spentTry, estimateTry, remainingTry, reason: 'over' };
}

export function parseVideoPrefs(raw: string | null | undefined): VideoModelPrefs {
  try {
    const j = raw ? JSON.parse(raw) : null;
    if (!j) return DEFAULT_VIDEO_PREFS;
    let enabled = Array.isArray(j.enabled) ? (j.enabled as unknown[]).filter((x): x is string => typeof x === 'string' && !!findVideoModel(x)) : DEFAULT_VIDEO_PREFS.enabled;
    // Sonradan eklenen ücretsiz model eski ayarlarda açık gelir (kullanıcı kapatırsa `known` hatırlar).
    if (!j.known && !enabled.includes('cogvideox-flash')) enabled = ['cogvideox-flash', ...enabled];
    const h = j.heygen ?? {};
    return {
      enabled,
      selected: findVideoModel(j.selected) ? j.selected : enabled[0] ?? null,
      heygen: { avatarId: String(h.avatarId ?? ''), avatarName: String(h.avatarName ?? ''), voiceId: String(h.voiceId ?? ''), voiceName: String(h.voiceName ?? '') },
      monthlyMax: j.monthlyMax === null ? null : typeof j.monthlyMax === 'number' && j.monthlyMax >= 0 ? Math.floor(j.monthlyMax) : DEFAULT_VIDEO_PREFS.monthlyMax,
      monthlyBudgetTry:
        j.monthlyBudgetTry === null ? null : typeof j.monthlyBudgetTry === 'number' && j.monthlyBudgetTry >= 0 ? Math.round(j.monthlyBudgetTry) : DEFAULT_VIDEO_PREFS.monthlyBudgetTry,
    };
  } catch {
    return DEFAULT_VIDEO_PREFS;
  }
}
