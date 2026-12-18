import type { TextRequest } from './adapters';
import { lengthInstruction, toneInstruction, type TextTone } from './tone';
import { humanizeText } from './humanize';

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
  visual?: { scene: string; stock: string; photo?: string[]; album?: string; places?: string[]; scenes?: { scene: string; stock: string }[]; ordered?: boolean };
  /** Metin üslubu (İçerik → Metin tonu). */
  textTone?: TextTone;
  /** Arama kelimeleri için acentenin bölgesi (ör. "Çankaya, Ankara"). */
  place?: string;
}

/** Instagram akışında "… devamı"ndan önce görünen ilk cümle. */
export const HOOK_RULE =
  'İlk cümle akışta "… devamı"ndan önce görünen kısımdır (yaklaşık 125 karakter): kısa, dikkat çekici ve tek başına anlamlı olsun. "Merhaba", "Değerli takipçilerimiz" gibi selamlamayla başlama.';
/** Yapay zekâ kalıpları yerine doğal dil. */
export const CLICHE_RULE = '"Unutmayın ki", "Günümüz dünyasında", "Hepimizin bildiği gibi", "Sonuç olarak" gibi kalıp ifadeler ve uzun tire (—) kullanma; doğal, konuşur gibi yaz.';
/** Instagram aramasında bulunmak için metne doğal biçimde yerleşen anahtar ifadeler (hashtag değil). */
export function searchRule(place?: string): string {
  const ex = place ? `konu + bölge, ör. "${place.split(',')[0].trim()} kasko", "DASK yenileme"` : 'ör. "kasko yenileme", "DASK"';
  return `İnsanların Instagram aramasına yazacağı 1-2 anahtar ifadeyi (${ex}) metne doğal biçimde yerleştir; hashtag olarak yazma, kelime yığını yapma.`;
}

const RULES = [
  'Türkçe yaz; sade, samimi ve kurumsal bir dil kullan. Yazım ve noktalama kurallarına uy.',
  '"en ucuz", "en uygun fiyat", "kesin ödeme", "garanti", "%100", "bedava", "risksiz" gibi ifadeleri ASLA kullanma; kesin vaatte bulunma.',
  'Kişisel müşteri bilgisi, isim ya da örnek müşteri hikâyesi yazma.',
  'Fiyat, oran, indirim ya da kampanya belirtme. Teminat kapsamı hakkında kesin hüküm verme; ayrıntı için poliçeye ve acenteye yönlendir.',
  'Hashtag yazma (ayrıca eklenecek). En fazla bir uygun emoji kullanabilirsin; anma ve dini günlerde emoji kullanma.',
  'Tarih ve gün bilgisini doğru kullan; uydurma istatistik ya da kaynak verme.',
  HOOK_RULE,
  CLICHE_RULE,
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
      toneInstruction(day.textTone, { solemn: day.solemn, religious: day.category === 'dini' }),
      // Arama kelimeleri yalnızca sigorta konusu işlenebilen günlerde (anma, dini, milli günlerde değil).
      day.solemn || day.category === 'dini' || day.category === 'milli' ? '' : searchRule(day.place),
      previous ? `Önceki metin şuydu, bundan farklı bir metin yaz:\n"${previous.slice(0, 600)}"` : '',
      `Instagram ve Facebook için ${lengthInstruction(day.textTone)} bir paylaşım metni yaz. Yalnızca metni yaz; başlık, tırnak ya da açıklama ekleme.`,
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 600,
  };
}

/** Modelin yanıtını temizler: tırnak, "Metin:" gibi önekler ve modelin eklediği hashtagler atılır. */
export function cleanPostText(text: string): string {
  return humanizeText(text)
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
  /** Stil eklenmemiş sahne tarifi (görsel denetiminde "hedeflenen sahne" olarak kullanılır). */
  scene?: string;
}

/** Aynı sahne için farklı görünümler (3 alternatif ve "Yenile" için). */
export const IMAGE_STYLES = [
  'High-end commercial photography, cinematic golden-hour lighting with soft rim light, shot on a full-frame camera with a 50mm lens, shallow depth of field, rich realistic textures, refined color grading with deep navy and warm amber tones',
  'Award-winning editorial lifestyle photography, bright airy natural window light, carefully art-directed set with layered foreground and background props, crisp detail, elegant muted palette with one warm accent color, magazine cover quality',
  'Premium stylized 3D render, octane-style global illumination, glossy and matte materials, soft volumetric light and subtle reflections, sophisticated deep blue and gold palette, clean studio backdrop with depth',
];

/**
 * Sigorta ürünleri için yalnızca fotoğraf gerçekçiliğinde stiller: gerçek hayattan, duygusu olan anlar
 * (kaza sonrası, yolda kalma, hasar tespiti) 3D çizimde inandırıcı görünmüyor.
 */
export const PHOTO_STYLES = [
  'Cinematic documentary photography, authentic real-life moment captured candidly, natural dramatic light, shot on a full-frame camera with a 35mm lens, emotional storytelling, subtle film grain, rich true-to-life colors',
  'High-end commercial advertising photography, cinematic golden-hour or blue-hour lighting with soft rim light, shallow depth of field, polished color grading with deep navy and warm amber tones, premium campaign look',
  'Moody editorial photography, dramatic low-key lighting with strong contrast, reflective wet surfaces, atmospheric depth and haze, award-winning magazine quality',
];

/** Her tarife eklenen ortak kalite ve kompozisyon yönergesi. */
const QUALITY =
  'Clear single focal subject with meaningful storytelling details that make the theme instantly recognizable; balanced rule-of-thirds composition with depth (foreground, subject, background); professional advertising campaign quality, ultra detailed, sharp focus, natural proportions';

/** Yazı içeren nesneler (sahnede geçiyorsa görselde okunur yazı olmaması ayrıca istenir). */
export const TEXT_PRONE = /\b(documents?|forms?|polic(y|ies)|contracts?|papers?|reports?|calculators?|screens?|phones?|smartphones?|tablets?|laptops?|calendars?|charts?|signs?|signboards?|receipts?|invoices?|labels?|clipboards?|envelopes?|price tags?|newspapers?|books?|slips?|checks?)\b/i;

const PLACE_WORDS = /\b(turkey|turkish|türkiye|turkiye|istanbul|ankara|izmir|anatolia\w*|bosphorus|ottoman)\b/gi;
const RELIGIOUS_WORDS = /\b(mosques?|minarets?|church(es)?|cathedrals?|temples?|synagogues?|islam\w*|christian\w*|religio\w*|prayer|praying|quran|bible)\b/i;
const FLAG_WORDS = /\bflags?\b/i;

const isReligious = (day: DayContext) => day.category === 'dini';
const allowsFlag = (day: DayContext) => day.category === 'milli' || !!day.visual?.scene.match(FLAG_WORDS);

/** Ülke/şehir adlarını siler; günün kendi yer adları (ör. Ankara'nın başkent oluşu) korunur. */
function tidy(text: string, keep: string[] = []): string {
  const allowed = keep.map((k) => k.toLocaleLowerCase('tr-TR'));
  return text
    .replace(PLACE_WORDS, (w) => ((allowed.includes(w.toLocaleLowerCase('tr-TR')) || allowed.includes(w.toLowerCase())) ? w : ''))
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .trim();
}

const placesOf = (day: DayContext) => day.visual?.places ?? [];

const pick = <T,>(list: T[], i: number): T => list[((i % list.length) + list.length) % list.length];

/** Günden günden farklı başlangıç: aynı ürün her hafta aynı üç sahneyle gelmesin. */
function seedOf(day: DayContext): number {
  let h = 0;
  for (const ch of `${day.name}|${day.dateText}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Hasar anı sahneleri (kaza, yangın, sel, hırsızlık…): "iyimser" yerine gerçekçi ve ciddi ton istenir. */
export const DAMAGE_SCENE =
  /\b(crash\w*|collision|collided|rear-ended|pileup|crumpled|crushed|dented|dents|damaged?|smashed|shattered|cracked|cracks?|overturned|fire|flames|smoke|flooded|submerged|burst pipe|burglary|ransacked|stolen|forced|broken[- ]down|hail\w*|landslide|earthquake|storm|keyed|scraped)\b/i;

function compose(scene: string, day: DayContext, variant: number): string {
  const style = pick(day.category === 'urun' ? PHOTO_STYLES : IMAGE_STYLES, variant);
  const mood = day.solemn
    ? ' Calm, respectful, dignified atmosphere with muted desaturated colors and soft low-key light; no celebration, no festive elements.'
    : day.category === 'urun' && DAMAGE_SCENE.test(scene)
      ? ' Realistic, serious yet calm atmosphere: the damage is shown clearly and believably as the main subject, without drama or gore.'
      : day.category === 'urun'
        ? ' Striking, emotionally engaging hero shot that makes the insured risk or coverage instantly recognizable at a glance; warm, trustworthy atmosphere.'
        : ' Warm, optimistic and trustworthy atmosphere.';
  // Belge, takvim, ekran gibi yazı taşıyan nesnelerde modeller anlamsız yazı çiziyor; bu da denetimde elenmeye yol açıyordu.
  const blank = TEXT_PRONE.test(scene)
    ? ' Any documents, forms, screens, calendars, charts or signs show no legible writing: blank, abstract lines or softly out of focus.'
    : '';
  return `${scene.replace(/\.\s*$/, '')}. ${style}. ${QUALITY}.${mood}${blank} Vertical 4:5 composition.`;
}

/** Stok sonuçlarında (Pexels "alt", Pixabay "tags") bulunursa sonucu eleyen kelimeler. */
export function stockAvoidTerms(day: DayContext): string[] {
  const keep = placesOf(day).map((w) => w.toLowerCase());
  const out = ['istanbul', 'bosphorus', 'hagia', 'galata', 'cappadocia', 'skyline'].filter((w) => !keep.includes(w));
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
  const keep = placesOf(day);
  const photos = day.visual.photo ?? [];
  // Birden çok sahnesi olan konularda her alternatif farklı bir hikâye anlatır.
  const scenes = day.visual.scenes ?? [];
  if (scenes.length > 0) {
    const all = [{ scene: day.visual.scene, stock: day.visual.stock }, ...scenes];
    const s = pick(all, variant + (day.visual.ordered ? 0 : seedOf(day) % all.length));
    const scene = tidy(s.scene, keep);
    // Gerçek fotoğraf günlerinde stok araması yine fotoğraf listesinden gelir; sahne yalnızca yapay zekâ çizimi içindir.
    const stock = photos.length > 0 ? pick(photos, variant) : s.stock;
    return { imagePrompt: compose(scene, day, variant), stockQuery: tidy(stock, keep), scene };
  }
  // Gerçek fotoğraf günlerinde her alternatif farklı bir stok aramasıyla gelir.
  const stock = photos.length > 0 ? pick(photos, variant) : day.visual.stock;
  const scene = tidy(day.visual.scene, keep);
  return { imagePrompt: compose(scene, day, variant), stockQuery: tidy(stock, keep), scene };
}

/** Gerçek fotoğraf öncelikli gün mü? (Atatürk, milli günler, şehir günleri) */
export function prefersRealPhoto(day: DayContext): boolean {
  return (day.visual?.photo?.length ?? 0) > 0;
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
      '- Make it rich and specific, like a high-end ad campaign shot, never a plain or empty generic scene.',
      '- Keep it positive, warm and professional.',
    ].join('\n'),
    user: [
      `Occasion (Turkish name): ${day.name}`,
      day.description ? `Details (Turkish): ${day.description}` : '',
      day.solemn ? 'It is a solemn day of remembrance: calm, respectful, no celebration.' : '',
      'scene: one or two vivid sentences (max 60 words) describing only WHAT is shown: the main subject, 3-4 concrete storytelling props that make the theme unmistakable, the setting and the time of day. Avoid generic stock clichés (handshakes, plain umbrellas, empty offices). Do not describe photographic style.',
      'stockQuery: 2-4 simple English keywords describing the same subject, for a stock photo search.',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 350,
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
    const brief = { imagePrompt: compose(scene, ctx, variant), stockQuery, scene };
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
          : 'A young family seen from behind walking hand in hand toward their modern home at dusk, a car parked in the driveway, warm light glowing in the windows, a sense of safety and trust',
        day,
        variant,
      ),
      stockQuery: day.solemn ? 'candle white flower' : 'family home protection',
    }
  );
}
