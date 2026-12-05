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
export const MIN_RELEVANCE_SCORE = 7;

/** Puan iyi olsa bile görseli eleyen sorunlar. */
const BLOCKING = /\b(text|letters?|words?|numbers?|logos?|watermarks?|deform\w*|distort\w*|extra (limbs?|fingers?)|garbled|religio\w*|mosque|church|flag|celebrat\w*|unrelated|irrelevant)\b/i;

export function buildRelevanceRequest(topic: RelevanceTopic): VisionRequest {
  const rules = [
    'Reject (fits=false) if a typical Instagram follower would NOT immediately connect the image to the topic within two seconds, or if the main subject is generic and could belong to any post.',
    'Reject if the image contains readable text, letters, numbers, logos or watermarks.',
    'Reject if people or objects look deformed, distorted or obviously AI-broken (extra fingers, melted faces, impossible cars).',
    topic.category === 'dini' ? '' : 'Reject if religious buildings or symbols are prominent.',
    topic.category === 'milli' ? '' : 'Reject if a national flag is prominent.',
    topic.solemn ? 'This is a solemn day of remembrance: reject anything festive, celebratory or cheerful.' : '',
    topic.category === 'urun' || topic.category === 'sozluk'
      ? 'This is an insurance information post: the image must clearly show the insured subject or the situation (e.g. the vehicle, the home, the workplace, the accident or damage) described by the topic.'
      : '',
  ].filter(Boolean);
  return {
    system: [
      'You are a strict photo editor for an insurance agency\'s Instagram account in Turkey.',
      'You look at one image and decide whether it clearly fits the post topic. Be strict: when in doubt, reject.',
      'Reply ONLY with JSON: {"score": integer 0-10, "fits": boolean, "problems": string[], "reason": string}.',
      'score: how clearly the image depicts the topic (10 = unmistakable). problems: short English keywords such as "unrelated", "text", "deformed", "flag", "religious", "festive". reason: one short sentence in Turkish.',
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
  return v.fits && v.score >= MIN_RELEVANCE_SCORE && !v.problems.some((p) => BLOCKING.test(p));
}
