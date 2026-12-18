/**
 * Konuya göre video: uygulama 9:16 kısa video için sahne sahne senaryo ve İngilizce video istemleri yazar.
 * Video, kullanıcının seçtiği video aracında üretilir; çıkan video güne eklenince metin ve hashtagler hazırlanır.
 * (Expo Go'da video kodlama yapılamadığı ve ücretsiz video üretim servisi bulunmadığı için.)
 * React'ten bağımsız, test edilebilir.
 */

import { findBannedPhrases } from './ai/prompts';
import { clip } from './templates/cards';

export interface VideoShot {
  /** Video aracına yapıştırılacak İngilizce istem. */
  prompt: string;
  /** Videonun üzerine yazılacak kısa Türkçe metin. */
  text: string;
}

export interface VideoScript {
  /** İlk 2 saniyede ekranda görünecek dikkat çekici cümle. */
  hook: string;
  shots: VideoShot[];
  /** Son karede çağrı. */
  cta: string;
}

const SHOT_SUFFIX =
  'Vertical 9:16 video clip, about 5 seconds, smooth cinematic camera movement (slow dolly-in or gentle pan), photorealistic, natural light, people seen from behind or with faces out of focus, no text, no logos, no watermarks.';

export interface VideoSource {
  name: string;
  headline: string;
  description?: string;
  facts?: string[];
  /** Günün elle yazılmış İngilizce sahneleri (varsa sahne istemleri bunlardan yapılır). */
  scenes?: string[];
  points?: string[];
  solemn?: boolean;
}

export function buildVideoScriptRequest(src: VideoSource) {
  return {
    system: [
      'Bir sigorta acentesinin Instagram Reels videosu için kısa senaryo yazıyorsun.',
      'Yalnızca JSON döndür: {"kanca": string, "sahneler": [{"istem": string, "yazi": string}], "cagri": string}.',
      '- kanca: ilk 2 saniyede ekranda görünecek, merak uyandıran Türkçe cümle (en fazla 60 karakter).',
      '- sahneler: 3 ya da 4 sahne. "istem": video üretim aracına verilecek İngilizce sahne tarifi (gerçek hayattan bir an, kişiler arkadan ya da yüzleri seçilmeden; yazı, logo, ülke ya da şehir adı yok). "yazi": o sahnede ekranda görünecek kısa Türkçe metin (en fazla 50 karakter).',
      '- cagri: son karede kısa iletişim çağrısı (en fazla 50 karakter).',
      src.facts?.length ? '- Türkçe metinlerde YALNIZCA verilen bilgileri kullan; rakam, oran, süre ya da yeni şart ekleme.' : '- Türkçe metinlerde rakam, oran ve tutar yazma.',
      '- "en ucuz", "garanti", "kesin ödeme", "%100", "her şeyi karşılar" gibi ifadeler ASLA kullanma. Emoji ve hashtag yazma.',
      src.solemn ? '- Anma günü: saygılı ve sakin; satış dili yok.' : '',
    ]
      .filter(Boolean)
      .join('\n'),
    user: [
      `Konu: ${src.name}`,
      `Başlık: ${src.headline}`,
      src.description && !src.facts?.length ? `Açıklama: ${src.description}` : '',
      ...(src.facts ?? []).map((f) => `- ${f}`),
      src.scenes?.length ? `Örnek sahneler (İngilizce, ilham için): ${src.scenes.slice(0, 4).join(' | ')}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 700,
    json: true,
  };
}

const clean = (s: unknown, max: number) => clip(String(s ?? ''), max);
const isOk = (s: string) => s.length > 0 && findBannedPhrases(s).length === 0;

/** İstemin sonuna video biçimi ve güvenlik kuralları eklenir. */
export function shotPrompt(scene: string): string {
  return `${scene.replace(/\.\s*$/, '')}. ${SHOT_SUFFIX}`;
}

/**
 * Sahne tarifini temizler: yer adları ve "yazı/logo yok" gibi ifadeler çıkarılır (bunlar istemin sonuna zaten eklenir).
 * Önceden bu sözcükleri içeren sahne tamamen reddediliyordu; modeller sık sık "no text" yazdığı için yapay zekâ
 * senaryosu çoğu zaman atılıp hazır kalıba düşülüyordu.
 */
export function cleanScene(scene: string): string {
  return scene
    .replace(/[,;]?\s*\b(with\s+)?no\s+(on-?screen\s+)?(text|logos?|watermarks?|captions?|signs?)(\s*(,|or|and)\s*(logos?|text|watermarks?|captions?|signs?))*\b/gi, '')
    .replace(/\b(in|on|of|across|near)\s+(an?\s+)?(turkey|türkiye|turkish|istanbul|ankara|izmir|i̇stanbul)\b/gi, '')
    .replace(/\b(turkey|türkiye|turkish|istanbul|ankara|izmir)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .replace(/^[\s,.;]+|[\s,;]+$/g, '')
    .trim();
}

const pick = (j: any, ...keys: string[]) => keys.map((k) => j?.[k]).find((v) => v != null);

export function parseVideoScript(text: string): VideoScript | null {
  const m = text.replace(/```(?:json)?/gi, '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const hook = clean(pick(j, 'kanca', 'hook', 'acilis', 'açılış'), 60);
    const cta = clean(pick(j, 'cagri', 'çağrı', 'cta', 'kapanis', 'kapanış'), 50);
    const list = pick(j, 'sahneler', 'shots', 'scenes', 'sahne');
    const raw: any[] = Array.isArray(list) ? list : [];
    const shots = raw
      .map((s) => ({ scene: cleanScene(String(pick(s, 'istem', 'prompt', 'scene', 'tarif') ?? '')).slice(0, 400), text: clean(pick(s, 'yazi', 'yazı', 'text', 'metin'), 50) }))
      .filter((s) => s.scene.length > 10 && isOk(s.text))
      .slice(0, 4)
      .map((s) => ({ prompt: shotPrompt(s.scene), text: s.text }));
    if (!isOk(hook) || shots.length < 3) return null;
    return { hook, shots, cta: isOk(cta) ? cta : 'Sorularınız için bize ulaşın' };
  } catch {
    return null;
  }
}

const GENERIC_SCENES = [
  'a family seen from behind walking toward their modern home at golden hour, a car parked in the driveway',
  'an insurance advisor seen from behind explaining a policy document to a couple at a bright office desk',
  'a calm city street at dusk with soft traffic light trails and warm shop windows',
];

/** Gündem notundaki yapay zekâ talimatları ("Ton: …", "Haber ayrıntısı: …") ekran yazısı olamaz. */
const INSTRUCTION = /^(ton|haber ayrıntısı|gündem konusu|paylaşım fikri|ilk cümle|ilgili sigorta konusu|popüler kültür konusu|son dakika haberi|video konusu)(?=[\s:(]|$)|kulüp arması|(^|\s)(kullanma|yazma|ekleme|kullan)(?=[\s.,;:]|$)/iu;

/** Seçilen fikrin önerdiği ilk cümle (gündem notunda tırnak içinde). */
export function suggestedHook(description = ''): string | null {
  const m = /İlk cümle olarak şunu ya da benzerini kullan: "([^"]+)"/u.exec(description);
  return m ? m[1].trim() : null;
}

/** Metin hizmeti yoksa: günün sahneleri ve kart maddeleriyle basit bir senaryo. */
export function fallbackVideoScript(src: VideoSource, agencyName?: string): VideoScript {
  const scenes = [...(src.scenes ?? []), ...GENERIC_SCENES].slice(0, 3);
  // Açılış yazısı sahnelerde tekrar etmesin; bilgi azsa genel ama doğru cümleler.
  const texts = [...new Set([...(src.points ?? []), src.name, 'Detayları birlikte inceleyelim', 'Sorularınızı yanıtlayalım', 'Size uygun teminatı birlikte seçelim'])].filter(
    (x) => x && x.trim() !== src.headline.trim() && !INSTRUCTION.test(x.trim()),
  );
  const hook = suggestedHook(src.description);
  return {
    hook: clip(hook && hook.length <= 60 ? hook : src.headline, 60),
    // Bilgi azsa (açıklama yok, ad = başlık) metin sayısı sahne sayısından az kalabilir; tanımsız metin çökertmesin.
    shots: scenes.map((s, i) => ({ prompt: shotPrompt(s), text: clip(texts[i] ?? '', 50) })),
    cta: agencyName ? clip(`${agencyName} · bize ulaşın`, 50) : 'Sorularınız için bize ulaşın',
  };
}

/** Tüm senaryo, tek seferde kopyalamak için. */
export function scriptAsText(s: VideoScript): string {
  return [
    `Açılış yazısı: ${s.hook}`,
    ...s.shots.map((sh, i) => `\nSahne ${i + 1}\nİstem: ${sh.prompt}\nEkran yazısı: ${sh.text}`),
    `\nKapanış yazısı: ${s.cta}`,
  ].join('\n');
}

/* ---------- Yapay zekâ ile video (sahne görsellerinden) ---------- */

/** Video istemindeki sahne tarifi (sondaki video kuralları çıkarılır). */
export function sceneOf(shot: Pick<VideoShot, 'prompt'>): string {
  const i = shot.prompt.indexOf(SHOT_SUFFIX);
  return (i >= 0 ? shot.prompt.slice(0, i) : shot.prompt).replace(/[.\s]+$/, '').trim();
}

/** Sahne görseli için istem: dikey, fotoğraf gerçekçiliğinde, yazısız. */
export function imagePromptOf(shot: Pick<VideoShot, 'prompt'>): string {
  return `${sceneOf(shot)}. Vertical portrait composition with the main subject centered, photorealistic, natural light, cinematic depth of field, people seen from behind or with faces out of focus, no text, no logos.`;
}

const STOP = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'with', 'and', 'or', 'to', 'from', 'seen', 'behind', 'their', 'his', 'her', 'is', 'are', 'by', 'for', 'into', 'near']);

/** Stok fotoğraf sitesi için sahneden birkaç anahtar kelime. */
export function stockQueryOf(shot: Pick<VideoShot, 'prompt'>): string {
  return sceneOf(shot)
    .toLowerCase()
    .replace(/[^a-z\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .slice(0, 5)
    .join(' ');
}

export interface SlidePlan {
  /** Sahne görselinin sırası (images dizisinde). */
  image: number;
  duration: number;
  text: string;
  subtext: string;
}

/**
 * Videonun sahne planı: açılış yazısı ilk görselin üzerinde, her sahne kendi yazısıyla, kapanışta çağrı ve acente adı.
 * Toplam süre yaklaşık 3 + 4×sahne + 3,5 sn.
 */
export function slidePlan(script: VideoScript, imageCount: number, agencyName = ''): SlidePlan[] {
  if (imageCount <= 0) return [];
  const at = (i: number) => Math.min(i, imageCount - 1);
  return [
    { image: 0, duration: 3, text: script.hook, subtext: '' },
    ...script.shots.map((s, i) => ({ image: at(i), duration: 4, text: s.text, subtext: '' })),
    { image: at(script.shots.length - 1), duration: 3.5, text: script.cta, subtext: agencyName },
  ];
}

export const planSeconds = (plan: SlidePlan[]) => plan.reduce((n, s) => n + s.duration, 0);

/* ---------- Video kurgu stili (uygulamada oluşturulan video) ---------- */

export type VideoTransition = 'fade' | 'slide' | 'zoom' | 'none';

export const TRANSITION_LABELS: Record<VideoTransition, string> = { fade: 'Yumuşak', slide: 'Kaydırma', zoom: 'Yakınlaşma', none: 'Kesme' };

export interface VideoStyle {
  transition: VideoTransition;
  /** Marka rengiyle vurgu çizgisi ve ilerleme çubuğu. */
  brandColor: boolean;
  /** Sağ üst köşede logo. */
  logo: boolean;
  /** Üstte sahne ilerleme çubuğu. */
  progress: boolean;
}

export const DEFAULT_VIDEO_STYLE: VideoStyle = { transition: 'fade', brandColor: true, logo: true, progress: true };

export function parseVideoStyle(raw: string | null | undefined): VideoStyle {
  try {
    const j = raw ? JSON.parse(raw) : {};
    const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
    return {
      transition: j?.transition in TRANSITION_LABELS ? j.transition : DEFAULT_VIDEO_STYLE.transition,
      brandColor: bool(j?.brandColor, DEFAULT_VIDEO_STYLE.brandColor),
      logo: bool(j?.logo, DEFAULT_VIDEO_STYLE.logo),
      progress: bool(j?.progress, DEFAULT_VIDEO_STYLE.progress),
    };
  } catch {
    return DEFAULT_VIDEO_STYLE;
  }
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Yerel video modülüne gidecek kurgu seçenekleri (geçersiz renk ya da logo yoksa o öğe çizilmez). */
export function slideshowStyleOptions(style: VideoStyle, brand: { primary?: string | null; logoUri?: string | null }) {
  const color = (brand.primary ?? '').trim();
  return {
    transition: style.transition,
    accent: style.brandColor && HEX.test(color) ? color : undefined,
    logo: style.logo && brand.logoUri ? brand.logoUri : undefined,
    progress: style.progress,
  };
}

/** Geçişler sahnenin son yarım saniyesinde olur; toplam süre değişmez. */
export const TRANSITION_SECONDS = 0.5;

/* ---------- Havuz: görselden animasyon ---------- */

export interface AnimationSlide {
  duration: number;
  text: string;
  subtext: string;
  /** Marka renginde açılış / kapanış kartı (görsel yerine logo ve yazı). */
  card?: 'intro' | 'outro';
}

/**
 * Görselden kısa animasyon planı. `cards`: başta logolu açılış, sonda iletişim bilgili kapanış kartı
 * (web'de çizilir); yoksa iletişim, görselin üstünde ikinci sahnede yazar.
 */
export function animationPlan(
  headline: { title: string; subtitle?: string },
  opts: { agencyName?: string; phone?: string; website?: string; quiet?: boolean; cards?: boolean },
): AnimationSlide[] {
  const title = clip(headline.title.trim(), 70);
  const sub = clip((headline.subtitle ?? '').trim(), 60);
  const agency = (opts.agencyName ?? '').trim();
  const reach = [(opts.phone ?? '').trim(), (opts.website ?? '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '')].filter(Boolean).join(' · ');
  if (opts.cards) {
    return [
      { duration: 1.6, card: 'intro', text: agency, subtext: '' },
      { duration: opts.quiet ? 5 : 4.5, text: title, subtext: sub },
      { duration: 3, card: 'outro', text: opts.quiet ? agency : 'Sorularınız için bize ulaşın', subtext: opts.quiet ? reach : [agency, reach].filter(Boolean).join('\n') },
    ];
  }
  if (opts.quiet) return [{ duration: 7, text: title, subtext: [sub, agency].filter(Boolean).join(' · ') }];
  const contact = [agency, (opts.phone ?? '').trim()].filter(Boolean).join(' · ');
  return [
    { duration: 4, text: title, subtext: sub },
    { duration: 3.5, text: 'Sorularınız için bize ulaşın', subtext: contact },
  ];
}
