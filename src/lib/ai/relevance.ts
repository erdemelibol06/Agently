/**
 * Görsel denetimi: üretilen ya da bulunan her görsel, Havuz'a girmeden önce görüntüyü okuyabilen
 * bir yapay zekâ modeline gösterilir. Konuyla açıkça ilgili değilse, üzerinde yazı/logo varsa,
 * insanlar bozuksa ya da günün ruhuna aykırıysa (anma gününde kutlama, alakasız dini yapı, bayrak) elenir.
 * Hiçbir görsel geçemezse o gün için görsel üretilmez: alakasız görsel yerine hiç görsel olmaması tercih edilir.
 */

export interface RelevanceTopic {
  /** Türkçe gün/konu adı (ör. "Zorunlu Trafik Sigortası · Hasar anında ne yapmalı?"). */
  name: string;
  description?: string;
  /** Görsel için hedeflenen sahne (İngilizce). */
  scene?: string;
  /** ozelGunler kategorisi: milli, anma, dini, urun, sozluk… */
  category?: string;
  solemn?: boolean;
}

export interface VisionRequest {
  system: string;
  user: string;
}

export interface Verdict {
  fits: boolean;
  score: number;
  problems: string[];
  /** Kısa Türkçe gerekçe (Havuz'da elenme sebebi olarak gösterilir). */
  reason: string;
}

/** Bu puanın altındaki görseller konuyla yeterince ilgili sayılmaz. */
export const MIN_RELEVANCE_SCORE = 6;

/**
 * Denetleyicinin kullanabileceği sorun adları. Yalnızca bunlar görseli eler; serbest metin
 * (ör. "no text", "slightly dark", "small blurry plate") görseli elemez.
 */
export const BLOCKING_PROBLEMS = ['unrelated', 'prominent_text', 'logo', 'watermark', 'deformed', 'flag', 'religious', 'festive'] as const;
const NON_BLOCKING_HINT = ['minor_text', 'generic', 'low_quality', 'dark'];

const norm = (p: string) => p.trim().toLowerCase().replace(/[\s-]+/g, '_');

export function buildRelevanceRequest(topic: RelevanceTopic): VisionRequest {
  const conceptual = topic.category === 'sozluk';
  const rules = [
    topic.scene
      ? 'Main question: does the image clearly show the MAIN SUBJECT of the intended scene (the key objects or situation), in a way that suits the topic? Small differences in details, colors, camera angle or props are fine.'
      : 'Main question: does the image clearly show something a viewer would associate with the topic?',
    conceptual
      ? 'This is an insurance glossary term. A symbolic or conceptual still life (documents, coins, scales, shields, house or car models, calendars) is EXPECTED and acceptable; do not require a literal real-life situation.'
      : '',
    topic.category === 'urun'
      ? 'This is an insurance information post: the image should show the insured subject or the covered situation from the intended scene (e.g. the vehicle, the home, the workplace, the hospital, the accident or damage). A generic lifestyle photo that does not show the insured subject or risk (people jogging, a scenic view, a balcony with plants, a row of houses) is "unrelated".'
      : '',
    'Use "unrelated" only if the main subject is missing or replaced by something that has nothing to do with the topic.',
    'Use "prominent_text" only for large, clearly legible words or letters that would distract in a post. Small, blurred, partial or unreadable text (on documents, screens, license plates, background signs) is acceptable: report it as "minor_text".',
    'Use "logo" only for a clearly visible real brand logo; "watermark" for stock-site watermarks.',
    'Use "deformed" only for obvious AI errors that a viewer would notice (melted faces, extra fingers, impossible cars), not for slight imperfections.',
    topic.category === 'dini' ? '' : 'Use "religious" if religious buildings or symbols are prominent.',
    topic.category === 'milli' ? '' : 'Use "flag" if a national flag is prominent.',
    topic.solemn ? 'This is a solemn day of remembrance: use "festive" for anything celebratory or cheerful.' : '',
  ].filter(Boolean);
  return {
    system: [
      'You are a fair photo editor for an insurance agency\'s Instagram account in Turkey.',
      'You look at one image and decide whether it can be used for the post. The headline and logo are added later, so the image only needs to illustrate the topic.',
      'Reply ONLY with JSON: {"score": integer 0-10, "fits": boolean, "problems": string[], "reason": string}.',
      `score: how well the image shows the intended scene and suits the topic (10 = perfect, 6 = clearly usable). problems: only keywords from this list: ${[...BLOCKING_PROBLEMS, ...NON_BLOCKING_HINT].join(', ')}; empty if none. reason: one short sentence in Turkish.`,
    ].join('\n'),
    user: [
      `Post topic (Turkish): ${topic.name}`,
      topic.description ? `Topic details (Turkish): ${topic.description.slice(0, 400)}` : '',
      topic.scene ? `Intended scene: ${topic.scene.slice(0, 400)}` : '',
      'Rules:',
      ...rules.map((r) => `- ${r}`),
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

/** Modelin yanıtını güvenle okur; bozuksa null (denetlenemedi sayılır, görsel kabul edilmez). */
export function parseVerdict(text: string): Verdict | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const j = JSON.parse(match[0]);
    const score = Number(j.score);
    if (!Number.isFinite(score)) return null;
    const problems: string[] = Array.isArray(j.problems) ? j.problems.filter((p: unknown): p is string => typeof p === 'string').slice(0, 6) : [];
    const reason = typeof j.reason === 'string' ? j.reason.trim().slice(0, 160) : '';
    return { fits: j.fits === true, score: Math.max(0, Math.min(10, Math.round(score))), problems, reason };
  } catch {
    return null;
  }
}

/** Görsel Havuz'a girebilir mi? Model "uygun" demeli, puan yeterli olmalı, engelleyici sorun olmamalı. */
export function isAccepted(v: Verdict): boolean {
  const blocking = new Set<string>(BLOCKING_PROBLEMS);
  return v.fits && v.score >= MIN_RELEVANCE_SCORE && !v.problems.some((p) => blocking.has(norm(p)));
}
