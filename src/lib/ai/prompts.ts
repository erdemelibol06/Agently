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
  /** ozelGunler.json kategorisi: milli, anma, dini, genel, sigorta, yerel, mevsimsel, ozel. */
  category?: string;
  /** Elle yazılmış İngilizce sahne ve stok kelimeleri (varsa yapay zekâya sorulmaz). */
  visual?: { scene: string; stock: string };
}

const RULES = [
  'Türkçe yaz; sade, samimi ve kurumsal bir dil kullan. Yazım ve noktalama kurallarına uy.',
  '"en ucuz", "en uygun fiyat", "kesin ödeme", "garanti", "%100", "bedava", "risksiz" gibi ifadeleri ASLA kullanma; kesin vaatte bulunma.',
  'Kişisel müşteri bilgisi, isim ya da örnek müşteri hikâyesi yazma.',
  'Fiyat, oran, indirim ya da kampanya belirtme. Teminat kapsamı hakkında kesin hüküm verme; ayrıntı için poliçeye ve acenteye yönlendir.',
  'Hashtag yazma (ayrıca eklenecek). En fazla bir uygun emoji kullanabilirsin; anma ve dini günlerde emoji kullanma.',
  'Tarih ve gün bilgisini doğru kullan; uydurma istatistik ya da kaynak verme.',
].join('\n- ');

export function buildPostTextRequest(day: DayContext, previous?: string): TextRequest {
  const tone = day.solemn
    ? 'Bu bir anma günüdür: ağırbaşlı ve saygılı yaz; sigorta ürünü, tanıtım ya da satış ifadesi KULLANMA.'
    : day.category === 'dini'
      ? 'Bu bir dini gündür: saygılı ve içten bir kutlama yaz; sigorta ürünü ya da satış ifadesi KULLANMA.'
      : day.category === 'milli'
        ? 'Bu bir milli bayramdır: coşkulu ve saygılı bir kutlama yaz; sigorta ürünü ya da satış ifadesi KULLANMA.'
        : 'Günün anlamına değin; uygunsa günün konusunu sigorta bilinciyle doğal ve bilgilendirici bir şekilde ilişkilendir, satış baskısı yapma.';
  return {
    system: `Sen bir sigorta acentesinin sosyal medya metin yazarısın. Kurallar:\n- ${RULES}`,
    user: [
      `Özel gün: ${day.name} (${day.dateText}).`,
      day.description ? `Bilgi: ${day.description}` : '',
      day.agencyName ? `Acente: ${day.agencyName} (metnin sonunda acente adıyla kısa bir dilek ya da imza olabilir).` : '',
      tone,
      previous ? `Önceki metin şuydu, bundan farklı bir metin yaz:\n"${previous.slice(0, 600)}"` : '',
      'Instagram ve Facebook için 2-4 cümlelik bir paylaşım metni yaz. Yalnızca metni yaz; başlık, tırnak ya da açıklama ekleme.',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 600,
  };
}

/** Modelin yanıtını temizler: tırnak, "Metin:" gibi önekler ve modelin eklediği hashtagler atılır. */
export function cleanPostText(text: string): string {
  return text
    .replace(/^\s*(paylaşım metni|metin)\s*:\s*/i, '')
    .replace(/(^|\s)#[^\s#]+/g, '$1')
    .replace(/^["“”']+|["“”']+$/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/* ---------- Görsel tarifi ---------- */

/**
 * Görselin konuyla uyumu için kurallar:
 * 1. Listedeki her günün elle yazılmış bir sahnesi vardır (ozelGunler.json → visual). Bu sahne doğrudan kullanılır,
 *    yapay zekâ yalnızca acenteye özel (visual'ı olmayan) günler için tarif yazar.
 * 2. Tariflerde ülke/şehir adı geçmez: "Turkey" yazınca modeller ve stok siteleri konudan bağımsız cami,
 *    İstanbul manzarası getirebiliyor.
 * 3. Dini gün değilse dini yapı/simge, milli gün değilse bayrak içeren tarif ve stok sonucu kabul edilmez.
 */

export interface ImageBrief {
  imagePrompt: string;
  stockQuery: string;
}

/** Aynı sahne için farklı görünümler (3 alternatif ve "Yenile" için). */
export const IMAGE_STYLES = [
  'Photorealistic, clean and modern, soft natural light, shallow depth of field, premium editorial look',
  'Elegant minimal flat illustration, soft gradients, harmonious corporate blue and warm accent colors',
  'Refined soft 3D render, gentle studio lighting, calm pastel palette, minimal background',
];

const PLACE_WORDS = /\b(turkey|turkish|türkiye|turkiye|istanbul|ankara|izmir|anatolia\w*|bosphorus|ottoman)\b/gi;
const RELIGIOUS_WORDS = /\b(mosques?|minarets?|church(es)?|cathedrals?|temples?|synagogues?|islam\w*|christian\w*|religio\w*|prayer|praying|quran|bible)\b/i;
const FLAG_WORDS = /\bflags?\b/i;

const isReligious = (day: DayContext) => day.category === 'dini';
const allowsFlag = (day: DayContext) => day.category === 'milli' || !!day.visual?.scene.match(FLAG_WORDS);

function tidy(text: string): string {
  return text.replace(PLACE_WORDS, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.])/g, '$1').trim();
}

function compose(scene: string, day: DayContext, variant: number): string {
  const style = IMAGE_STYLES[((variant % IMAGE_STYLES.length) + IMAGE_STYLES.length) % IMAGE_STYLES.length];
  const mood = day.solemn ? ' Calm, respectful and muted colors; no celebration, no festive elements.' : '';
  return `${scene.replace(/\.\s*$/, '')}. ${style}.${mood} Vertical 4:5 composition.`;
}

/** Stok sonuçlarında (Pexels "alt", Pixabay "tags") bulunursa sonucu eleyen kelimeler. */
export function stockAvoidTerms(day: DayContext): string[] {
  const out = ['istanbul', 'bosphorus', 'hagia', 'galata', 'cappadocia', 'skyline'];
  if (!isReligious(day)) out.push('mosque', 'minaret', 'church', 'cathedral', 'temple', 'islam', 'muslim', 'prayer', 'quran', 'ramadan');
  else out.push('church', 'cathedral', 'temple', 'christmas', 'bible');
  if (!allowsFlag(day)) out.push('flag');
  if (day.solemn) out.push('party', 'celebration', 'fireworks', 'balloons');
  return day.visual?.stock ? out.filter((w) => !day.visual!.stock.toLowerCase().includes(w)) : out;
}

/** Tarif konuya aykırı bir öğe içeriyor mu? (ör. kadın hakları günü için cami) */
export function briefViolations(brief: ImageBrief, day: DayContext): string[] {
  const text = `${brief.imagePrompt} ${brief.stockQuery}`;
  const v: string[] = [];
  if (!isReligious(day) && RELIGIOUS_WORDS.test(text)) v.push('religious');
  if (!allowsFlag(day) && FLAG_WORDS.test(text)) v.push('flag');
  return v;
}

/** Elle yazılmış sahne varsa doğrudan tarif üretir; yoksa null (yapay zekâya sorulmalı). */
export function briefFromVisual(day: DayContext, variant = 0): ImageBrief | null {
  if (!day.visual) return null;
  return { imagePrompt: compose(day.visual.scene, day, variant), stockQuery: tidy(day.visual.stock) };
}

/** Yalnızca elle yazılmış sahnesi olmayan (acenteye özel) günler için kullanılır. */
export function buildImageBriefRequest(day: DayContext): TextRequest {
  return {
    system: [
      'You write short English art-direction briefs for social media visuals of an insurance agency.',
      'Reply ONLY with JSON: {"scene": string, "stockQuery": string}.',
      'Rules:',
      '- The scene must literally and clearly depict the THEME of the occasion with concrete objects or people seen from behind (e.g. "women\'s rights" → a woman casting a vote; "teachers\' day" → a teacher\'s desk with books and an apple).',
      '- Never mention any country, city, nationality or landmark.',
      '- No religious buildings or symbols, no flags, no famous or real people, no text, letters or logos.',
      '- Keep it positive, warm and professional.',
    ].join('\n'),
    user: [
      `Occasion (Turkish name): ${day.name}`,
      day.description ? `Details (Turkish): ${day.description}` : '',
      day.solemn ? 'It is a solemn day of remembrance: calm, respectful, no celebration.' : '',
      'scene: one sentence describing only WHAT is shown (subject, objects, setting). Do not describe style.',
      'stockQuery: 2-4 simple English keywords describing the same subject, for a stock photo search.',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 250,
    json: true,
  };
}

/** Modelin yanıtından tarifi güvenle çıkarır; bozuk ya da konuya aykırıysa null. */
export function parseImageBrief(text: string, day?: DayContext, variant = 0): ImageBrief | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const j = JSON.parse(match[0]);
    const raw = typeof j.scene === 'string' ? j.scene : typeof j.imagePrompt === 'string' ? j.imagePrompt : '';
    const scene = tidy(raw).slice(0, 400);
    const stockQuery = typeof j.stockQuery === 'string' ? tidy(j.stockQuery).slice(0, 80) : '';
    if (!scene || !stockQuery) return null;
    const ctx = day ?? { name: '', dateText: '' };
    const brief = { imagePrompt: compose(scene, ctx, variant), stockQuery };
    return briefViolations(brief, ctx).length > 0 ? null : brief;
  } catch {
    return null;
  }
}

/** Metin hizmeti kullanılamazsa: elle yazılmış sahne, o da yoksa genel ve güvenli bir sigorta sahnesi. */
export function fallbackBrief(day: DayContext, variant = 0): ImageBrief {
  return (
    briefFromVisual(day, variant) ?? {
      imagePrompt: compose(
        day.solemn
          ? 'A single white flower and a softly lit candle on a dark calm background, quiet remembrance'
          : 'A protective umbrella sheltering a small house, a car and a family silhouette, trust and security concept',
        day,
        variant,
      ),
      stockQuery: day.solemn ? 'candle white flower' : 'family home protection',
    }
  );
}
