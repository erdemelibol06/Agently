import type { TextRequest } from './adapters';

/**
 * Komut (prompt) hazırlama ve mevzuat kontrolü.
 * 6. adımda TSB/SEDDK bilgi deposu ve hashtag kurallarıyla genişletilecek.
 */

/** Paylaşım metinlerinde kullanılmayacak ifadeler (mevzuata aykırı olabilecek vaatler). */
export const BANNED_PATTERNS: { label: string; re: RegExp }[] = [
  { label: 'en ucuz', re: /\ben\s+ucuz/ },
  { label: 'en uygun fiyat', re: /\ben\s+uygun\s+fiyat/ },
  { label: 'kesin ödeme', re: /\bkesin\s+ödeme/ },
  { label: 'garanti', re: /\bgaranti/ },
  { label: '%100', re: /%\s?100|yüzde\s+yüz/ },
  { label: 'bedava', re: /\bbedava/ },
  { label: 'risksiz', re: /\brisksiz/ },
];

export function findBannedPhrases(text: string): string[] {
  const lower = text.toLocaleLowerCase('tr');
  return BANNED_PATTERNS.filter((p) => p.re.test(lower)).map((p) => p.label);
}

export interface DayContext {
  name: string;
  dateText: string;
  description?: string;
  solemn?: boolean;
  agencyName?: string;
}

const RULES = [
  'Türkçe yaz; sade, samimi ve kurumsal bir dil kullan.',
  '"en ucuz", "en uygun fiyat", "kesin ödeme", "garanti", "%100", "bedava", "risksiz" gibi ifadeleri ASLA kullanma; kesin vaatte bulunma.',
  'Kişisel müşteri bilgisi, isim ya da örnek müşteri hikâyesi yazma.',
  'Fiyat, oran ya da kampanya belirtme.',
  'Hashtag ve emoji yazma (ayrıca eklenecek).',
].join('\n- ');

export function buildPostTextRequest(day: DayContext): TextRequest {
  const tone = day.solemn
    ? 'Bu bir anma günüdür: ağırbaşlı ve saygılı yaz; sigorta ürünü, tanıtım ya da satış ifadesi KULLANMA.'
    : 'Günün anlamına değin; uygunsa günün konusunu sigorta bilinciyle doğal bir şekilde ilişkilendir.';
  return {
    system: `Sen bir sigorta acentesinin sosyal medya metin yazarısın. Kurallar:\n- ${RULES}`,
    user: [
      `Özel gün: ${day.name} (${day.dateText}).`,
      day.description ? `Bilgi: ${day.description}` : '',
      day.agencyName ? `Acente: ${day.agencyName}` : '',
      tone,
      'Instagram ve Facebook için 2-4 cümlelik bir paylaşım metni yaz. Yalnızca metni yaz.',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 600,
  };
}

export function buildImageBriefRequest(day: DayContext): TextRequest {
  return {
    system:
      'You write short English art-direction briefs for social media visuals of a Turkish insurance agency. Reply ONLY with JSON: {"imagePrompt": string, "stockQuery": string}.',
    user: [
      `Special day in Turkey: ${day.name} (${day.dateText}).`,
      day.description ? `Context (Turkish): ${day.description}` : '',
      day.solemn ? 'It is a solemn day of remembrance: calm, respectful, muted colors, no celebration.' : '',
      'imagePrompt: one or two sentences describing a clean, modern, premium illustration or photo-like scene for a 4:5 Instagram post. Mention style, colors and composition. No text in the image.',
      'stockQuery: 2-4 English keywords to search a stock photo site.',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 300,
    json: true,
  };
}

export interface ImageBrief {
  imagePrompt: string;
  stockQuery: string;
}

/** Modelin yanıtından JSON'u güvenle çıkarır; bozuksa null. */
export function parseImageBrief(text: string): ImageBrief | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const j = JSON.parse(match[0]);
    const imagePrompt = typeof j.imagePrompt === 'string' ? j.imagePrompt.trim() : '';
    const stockQuery = typeof j.stockQuery === 'string' ? j.stockQuery.trim() : '';
    if (!imagePrompt || !stockQuery) return null;
    return { imagePrompt: imagePrompt.slice(0, 600), stockQuery: stockQuery.slice(0, 80) };
  } catch {
    return null;
  }
}

/** Metin modeli kullanılamazsa basit bir İngilizce tarif. */
export function fallbackBrief(day: DayContext): ImageBrief {
  return {
    imagePrompt: day.solemn
      ? `A calm, respectful, minimal illustration for a day of remembrance in Turkey ("${day.name}"), muted navy and white tones, soft light.`
      : `A clean, modern, premium flat illustration celebrating "${day.name}" in Turkey, soft corporate blue tones, warm light, elegant composition.`,
    stockQuery: day.solemn ? 'calm sky remembrance' : 'celebration turkey flag',
  };
}
