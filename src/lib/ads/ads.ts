/**
 * Reklam (tanıtım görseli) tasarımı: saf mantık.
 * Görsel; yapay zekânın çizdiği yazısız bir arka plan ve kart görselleri ile uygulamanın bastığı yazılardan
 * (logo, üst yazı, başlık, ürün kartları, öne çıkanlar, çağrı) oluşur. Böylece Türkçe yazılar her zaman doğru,
 * marka renkleri ve logo kusursuz olur; yasaklı ifadeler kaydetmeden önce denetlenir.
 */
import type { TextRequest } from '../ai/adapters';
import { findBannedPhrases } from '../ai/prompts';
import { lengthInstruction, toneInstruction, type TextTone } from '../ai/tone';
import type { CardIcon } from '../templates/templates';
import { BACKGROUND_PRESETS, PRODUCT_AD_COPY, PRODUCT_AD_SCENES, type ScenePair } from './scenes';

export const MAX_CARDS = 3;
export const MAX_FEATURES = 4;

export const LIMITS = { overline: 32, headline: 34, cardTitle: 34, cardText: 80, feature: 34, ctaTitle: 36, ctaText: 70 } as const;

export interface AdCard {
  productId: string | null;
  title: string;
  text: string;
  icon: CardIcon;
  /** Kart görselinin Türkçe istemi. */
  scene: string;
  image: string | null;
}

export interface AdFeature {
  icon: CardIcon;
  label: string;
}

export interface AdDesign {
  overline: string;
  headline: string;
  cards: AdCard[];
  features: AdFeature[];
  ctaTitle: string;
  ctaText: string;
  /** Arka plan görselinin Türkçe istemi. */
  background: string;
  backgroundImage: string | null;
  /** Telefon ve web adresi çağrının altında gösterilsin mi? */
  showContact: boolean;
  /** Şablon (düzen). */
  layout: AdLayout;
  /** Paylaşıma eklerken hikâye (9:16) sürümü de hazırlansın mı? */
  withStory: boolean;
  /** Yapay zekâya verilen konu / vurgu (isteğe bağlı). */
  brief: string;
}

export type AdLayout = 'vitrin' | 'manset' | 'liste' | 'koyu' | 'sade';

export interface AdLayoutInfo {
  id: AdLayout;
  name: string;
  description: string;
  /** Kart görselleri bu şablonda kullanılıyor mu? */
  cardImages: boolean;
  /** Öne çıkanlar bu şablonda gösteriliyor mu? */
  features: boolean;
}

export const AD_LAYOUTS: AdLayoutInfo[] = [
  { id: 'vitrin', name: 'Vitrin', description: 'Manzara üstünde görselli ürün kartları', cardImages: true, features: true },
  { id: 'manset', name: 'Manşet', description: 'Tam sayfa fotoğraf, büyük başlık, ürün etiketleri', cardImages: false, features: true },
  { id: 'liste', name: 'Liste', description: 'Üstte fotoğraf, altta ürün satırları', cardImages: true, features: false },
  { id: 'koyu', name: 'Premium koyu', description: 'Koyu zemin, altın vurgular, yuvarlak görseller', cardImages: true, features: true },
  { id: 'sade', name: 'Sade', description: 'Açık zemin, büyük başlık, simgeli ürün kutuları', cardImages: false, features: false },
];

export const layoutInfo = (id: AdLayout): AdLayoutInfo => AD_LAYOUTS.find((l) => l.id === id) ?? AD_LAYOUTS[0];
const isLayout = (v: unknown): v is AdLayout => AD_LAYOUTS.some((l) => l.id === v);

export interface AdProductInfo {
  id: string;
  short: string;
  group: string;
  tagline: string;
}

/** Reklam kartlarında seçilebilen simgeler (Türkçe adlarıyla). */
export const AD_ICONS: { id: CardIcon; label: string }[] = [
  { id: 'car', label: 'Araç' },
  { id: 'shield', label: 'Kalkan' },
  { id: 'heart', label: 'Sağlık' },
  { id: 'home', label: 'Ev' },
  { id: 'store', label: 'İşyeri' },
  { id: 'users', label: 'Aile' },
  { id: 'umbrella', label: 'Şemsiye' },
  { id: 'plane', label: 'Seyahat' },
  { id: 'briefcase', label: 'Meslek' },
  { id: 'truck', label: 'Taşıma' },
  { id: 'boat', label: 'Tekne' },
  { id: 'paw', label: 'Evcil hayvan' },
  { id: 'leaf', label: 'Tarım' },
  { id: 'piggy', label: 'Birikim' },
  { id: 'handshake', label: 'Güven' },
  { id: 'clock', label: 'Hız' },
  { id: 'calendar', label: 'Takvim' },
  { id: 'phone', label: 'Telefon' },
  { id: 'star', label: 'Yıldız' },
  { id: 'book', label: 'Bilgi' },
];

const PRODUCT_ICON: Record<string, CardIcon> = {
  trafik: 'car',
  kasko: 'shield',
  imm: 'car',
  dask: 'home',
  konut: 'home',
  isyeri: 'store',
  tss: 'heart',
  oss: 'heart',
  seyahat: 'plane',
  'ferdi-kaza': 'umbrella',
  hayat: 'users',
  bes: 'piggy',
  nakliyat: 'truck',
  tarim: 'leaf',
  evcil: 'paw',
  tekne: 'boat',
  koltuk: 'car',
};

const GROUP_ICON: Record<string, CardIcon> = { arac: 'car', konut: 'home', isyeri: 'store', saglik: 'heart', hayat: 'users', meslek: 'briefcase' };

export const iconForProduct = (p: AdProductInfo): CardIcon => PRODUCT_ICON[p.id] ?? GROUP_ICON[p.group] ?? 'shield';

export const DEFAULT_FEATURES: AdFeature[] = [
  { icon: 'handshake', label: 'Güvenilir çözüm ortağı' },
  { icon: 'shield', label: 'Geniş teminat seçenekleri' },
  { icon: 'clock', label: 'Hızlı teklif ve poliçe' },
  { icon: 'users', label: 'Uzman danışmanlık' },
];

/** Öne çıkanlar için hazır öneriler. */
export const FEATURE_SUGGESTIONS: AdFeature[] = [
  ...DEFAULT_FEATURES,
  { icon: 'phone', label: 'Tek telefonla destek' },
  { icon: 'calendar', label: 'Yenileme hatırlatması' },
  { icon: 'star', label: 'Yıllara dayanan deneyim' },
  { icon: 'heart', label: 'Hasar anında yanınızda' },
];

/** Ürünün reklam kartı (kullanıcının düzenlediği istem varsa o kullanılır). */
export function cardFromProduct(p: AdProductInfo, customScenes: Record<string, string> = {}): AdCard {
  return {
    productId: p.id,
    title: p.short,
    text: PRODUCT_AD_COPY[p.id] ?? p.tagline,
    icon: iconForProduct(p),
    scene: customScenes[p.id]?.trim() || PRODUCT_AD_SCENES[p.id]?.tr || `${p.short} ile ilgili, güven veren gerçekçi bir sahne`,
    image: null,
  };
}

export const DEFAULT_PRODUCTS = ['trafik', 'kasko', 'tss'];

export function defaultAd(products: AdProductInfo[], customScenes: Record<string, string> = {}): AdDesign {
  const cards = DEFAULT_PRODUCTS.map((id) => products.find((p) => p.id === id))
    .filter((p): p is AdProductInfo => !!p)
    .map((p) => cardFromProduct(p, customScenes));
  return {
    overline: 'Hayatın her anında',
    headline: 'Güvenceniz bizimle',
    cards,
    features: DEFAULT_FEATURES.map((f) => ({ ...f })),
    ctaTitle: 'Hemen teklif alın',
    ctaText: 'Size uygun sigorta çözümünü birlikte belirleyelim.',
    background: BACKGROUND_PRESETS[0].tr,
    backgroundImage: null,
    showContact: true,
    layout: 'vitrin',
    withStory: true,
    brief: '',
  };
}

/** Kayıtlı JSON'dan tasarımı güvenle okur; bozuksa null. */
export function parseAd(json: string | null | undefined): AdDesign | null {
  if (!json) return null;
  try {
    const j = JSON.parse(json) as Partial<AdDesign>;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const icon = (v: unknown): CardIcon => (AD_ICONS.some((i) => i.id === v) ? (v as CardIcon) : 'shield');
    return {
      overline: str(j.overline),
      headline: str(j.headline),
      cards: (Array.isArray(j.cards) ? j.cards : []).slice(0, MAX_CARDS).map((c) => ({
        productId: typeof c?.productId === 'string' ? c.productId : null,
        title: str(c?.title),
        text: str(c?.text),
        icon: icon(c?.icon),
        scene: str(c?.scene),
        image: typeof c?.image === 'string' ? c.image : null,
      })),
      features: (Array.isArray(j.features) ? j.features : []).slice(0, MAX_FEATURES).map((f) => ({ icon: icon(f?.icon), label: str(f?.label) })),
      ctaTitle: str(j.ctaTitle),
      ctaText: str(j.ctaText),
      background: str(j.background),
      backgroundImage: typeof j.backgroundImage === 'string' ? j.backgroundImage : null,
      showContact: j.showContact !== false,
      layout: isLayout(j.layout) ? j.layout : 'vitrin',
      withStory: j.withStory !== false,
      brief: str(j.brief),
    };
  } catch {
    return null;
  }
}

/** Görselde basılan tüm yazılar (yasaklı ifade denetimi için). */
export function adTexts(d: AdDesign): string[] {
  return [d.overline, d.headline, ...d.cards.flatMap((c) => [c.title, c.text]), ...d.features.map((f) => f.label), d.ctaTitle, d.ctaText].filter((s) => s.trim());
}

/** Paylaşıma hazırlamadan önce düzeltilmesi gerekenler (boşsa hazır). */
export function adProblems(d: AdDesign): string[] {
  const out: string[] = [];
  if (!d.headline.trim()) out.push('Ana başlığı yazın.');
  if (d.cards.length === 0) out.push('En az bir ürün kartı ekleyin.');
  d.cards.forEach((c, i) => {
    if (!c.title.trim()) out.push(`${i + 1}. kartın başlığını yazın.`);
  });
  const banned = [...new Set(adTexts(d).flatMap(findBannedPhrases))];
  if (banned.length) out.push(`Kullanılmaması gereken ifade: ${banned.map((b) => `"${b}"`).join(', ')}.`);
  const long: [string, string, number][] = [
    ['Üst yazı', d.overline, LIMITS.overline],
    ['Ana başlık', d.headline, LIMITS.headline],
    ['Çağrı başlığı', d.ctaTitle, LIMITS.ctaTitle],
    ['Çağrı metni', d.ctaText, LIMITS.ctaText],
  ];
  for (const [label, v, max] of long) if (v.trim().length > max) out.push(`${label} çok uzun (en fazla ${max} karakter).`);
  d.cards.forEach((c, i) => {
    if (c.title.trim().length > LIMITS.cardTitle) out.push(`${i + 1}. kartın başlığı çok uzun.`);
    if (c.text.trim().length > LIMITS.cardText) out.push(`${i + 1}. kartın açıklaması çok uzun (en fazla ${LIMITS.cardText} karakter).`);
  });
  return out;
}

/** Tasarımın kullandığı görsel dosyaları (silmek için). */
export const adFiles = (d: AdDesign): string[] => [d.backgroundImage, ...d.cards.map((c) => c.image)].filter((f): f is string => !!f);

/* ---------- Görsel istemleri: Türkçe görünür, İngilizce gönderilir ---------- */

/** Hazır istemlerin Türkçe → İngilizce karşılıkları (çeviri gerekmez). */
export function builtinEnglish(tr: string): string | null {
  const key = norm(tr);
  const all: ScenePair[] = [...BACKGROUND_PRESETS, ...Object.values(PRODUCT_AD_SCENES)];
  return all.find((s) => norm(s.tr) === key)?.en ?? null;
}

export const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');

/** Çeviri önbelleği anahtarı (kısa ve kararlı). */
export function sceneKey(tr: string): string {
  let h = 5381;
  for (const ch of norm(tr)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

const NO_TEXT = 'Absolutely no text, letters, numbers, words, logos, watermarks or signage anywhere in the image.';

/** Görsel modeline giden son istem (arka plan ya da kart görseli). */
export function adImagePrompt(sceneEn: string, kind: 'background' | 'card'): string {
  const scene = sceneEn.trim().replace(/\.\s*$/, '');
  if (kind === 'background') {
    return [
      `${scene}.`,
      'Wide establishing shot used as the full-bleed backdrop of a premium advertising poster: bright, airy and softly lit, with calm uncluttered open sky in the upper third and gentle depth of field.',
      'High-end commercial photography, photorealistic, refined color grading with deep navy blue and warm golden tones, ultra detailed, sharp.',
      NO_TEXT,
      'Vertical 4:5 composition.',
    ].join(' ');
  }
  return [
    `${scene}.`,
    'One clear main subject, centered and fully visible, framed for a tall vertical card, clean uncluttered background.',
    'Premium advertising photography, photorealistic, soft cinematic light, sharp focus, natural proportions, rich true-to-life colors.',
    NO_TEXT,
    'Vertical 3:4 composition.',
  ].join(' ');
}

/** Stok fotoğraf araması için İngilizce istemden kısa anahtar kelimeler. */
export function stockQueryOf(sceneEn: string): string {
  const stop = new Set(['a', 'an', 'the', 'with', 'and', 'of', 'on', 'in', 'at', 'its', 'by', 'to', 'from', 'for', 'behind', 'soft', 'warm', 'bright', 'modern']);
  return sceneEn
    .toLowerCase()
    .replace(/[^a-z\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stop.has(w))
    .slice(0, 4)
    .join(' ');
}

/** Kullanıcının Türkçe yazdığı istemi görsel modeli için İngilizceye çevirme isteği. */
export function buildSceneTranslationRequest(tr: string, kind: 'background' | 'card'): TextRequest {
  return {
    system: [
      'You convert a Turkish image description written by an insurance agency into a precise English prompt for a text-to-image model.',
      'Rules:',
      '- Keep every subject, object, person, place name, landmark, color, time of day and mood that is mentioned. Do not drop or change details.',
      '- Make it concrete and visual: describe only what is seen. Add tasteful photographic detail (lighting, setting) only where it fits the description.',
      '- Never ask for any text, letters, numbers, logos or brand names in the image.',
      kind === 'background' ? '- This is a wide background scene for a poster.' : '- This is a single-subject photo for a product card.',
      '- Maximum 70 words. Reply ONLY with JSON: {"prompt": string}.',
    ].join('\n'),
    user: `Turkish description: ${tr.trim()}`,
    maxTokens: 300,
    json: true,
  };
}

export function parseSceneTranslation(text: string): string | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const p = typeof j.prompt === 'string' ? j.prompt.trim() : '';
    return p.length >= 10 ? p.slice(0, 600) : null;
  } catch {
    return null;
  }
}

/* ---------- Paylaşım metni ---------- */

export function buildAdCaptionRequest(d: AdDesign, agencyName: string, tone?: TextTone): TextRequest {
  const products = d.cards.map((c) => `- ${c.title}: ${c.text}`).join('\n');
  return {
    system: [
      'Sen bir Türk sigorta acentesinin sosyal medya metin yazarısın. Instagram ve Facebook için Türkçe tanıtım metni yazarsın.',
      toneInstruction(tone),
      lengthInstruction(tone),
      'Kurallar:',
      '- "en ucuz", "en uygun fiyat", "kesin ödeme", "garanti", "%100", "bedava", "risksiz" ve benzeri vaatler kesinlikle yok.',
      '- Fiyat, indirim oranı, rakam ya da kampanya uydurma. Müşteri adı ya da kişisel bilgi yok.',
      '- Ürünleri kısaca tanıt, sonunda iletişime geçmeye davet et. Emoji en fazla 2 tane. Hashtag yazma.',
      '- Yalnızca paylaşım metnini yaz; başlık, tırnak ya da açıklama ekleme.',
    ]
      .filter(Boolean)
      .join('\n'),
    user: [
      agencyName ? `Acente: ${agencyName}` : '',
      `Görseldeki başlık: ${[d.overline, d.headline].filter((s) => s.trim()).join(' – ')}`,
      `Görseldeki ürünler:\n${products}`,
      d.features.length ? `Öne çıkanlar: ${d.features.map((f) => f.label).join(', ')}` : '',
      `Çağrı: ${d.ctaTitle}${d.ctaText ? `, ${d.ctaText}` : ''}`,
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 600,
  };
}

/** Yapay zekâ yoksa: görseldeki yazılardan kurulan sade metin. */
export function fallbackAdCaption(d: AdDesign, agencyName: string): string {
  const lines = [
    `${d.headline.trim()}${d.headline.trim().endsWith('.') ? '' : '.'}`,
    '',
    ...d.cards.map((c) => `• ${c.title.trim()}: ${c.text.trim()}`),
    '',
    [d.ctaTitle.trim(), d.ctaText.trim()].filter(Boolean).join('. ') + (agencyName ? ` ${agencyName} olarak bize ulaşabilirsiniz.` : ''),
  ];
  return lines.join('\n').trim();
}

/** Reklamın hashtagleri için ürün adları. */
export const adTopics = (d: AdDesign): string[] => d.cards.map((c) => c.title).filter((s) => s.trim());

/**
 * Tek satıra sığacak yazı boyutu (1080 px ölçeğinde). `ratio`: harf başına ortalama genişlik / yazı boyutu
 * (Inter kalın büyük harfte ~0,68). iOS'taki otomatik küçültmeye güvenmeden her yerde aynı sonucu verir.
 */
export function fitSize(text: string, maxWidth: number, base: number, ratio = 0.68, min = base * 0.5): number {
  const len = Math.max(1, text.trim().length);
  return Math.max(min, Math.min(base, maxWidth / (len * ratio)));
}

/** Kart başlığı için: en uzun kelime tek satıra sığmalı (kelimeler bölünmesin). */
export function fitWordSize(text: string, maxWidth: number, base: number, ratio = 0.7): number {
  const longest = text.trim().split(/\s+/).reduce((m, w) => Math.max(m, w.length), 1);
  return Math.max(base * 0.55, Math.min(base, maxWidth / (longest * ratio)));
}

/** Satırlara bölme tahmini (kelime kelime). */
export function estimateLines(text: string, maxWidth: number, size: number, ratio = 0.7): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let lines = 1;
  let used = 0;
  for (const w of words) {
    const wl = w.length * ratio * size;
    const add = used === 0 ? wl : used + ratio * size + wl;
    if (add > maxWidth && used > 0) {
      lines += 1;
      used = wl;
    } else used = add;
  }
  return lines;
}

/**
 * Kart başlığı: önce iki satıra sığdırmaya çalışır (boyut en çok %28 küçülür); olmazsa üç satıra izin verir.
 * Kelimeler hiçbir zaman bölünmez.
 */
export function fitTitle(text: string, maxWidth: number, base: number): { size: number; lines: number } {
  const start = fitWordSize(text, maxWidth, base);
  for (let s = start; s >= base * 0.72; s -= 1) if (estimateLines(text, maxWidth, s) <= 2) return { size: s, lines: 2 };
  for (let s = start; s >= base * 0.55; s -= 1) if (estimateLines(text, maxWidth, s) <= 3) return { size: s, lines: 3 };
  return { size: base * 0.55, lines: 3 };
}

/* ---------- Reklam metinleri (yapay zekâ) ---------- */

export interface AdCopyProduct {
  title: string;
  /** Ürünle ilgili kaynaklı bilgiler (kart metni uydurma olmasın diye). */
  facts: string[];
}

export interface AdCopy {
  overline: string;
  headline: string;
  cards: string[];
  features: string[];
  ctaTitle: string;
  ctaText: string;
}

/** Görseldeki tüm yazıları (kart başlıkları hariç: ürün adları) tek seferde yazdırma isteği. */
export function buildAdCopyRequest(
  d: AdDesign,
  o: { agencyName: string; tone?: TextTone; brief?: string; products: AdCopyProduct[]; previous?: AdCopy | null },
): TextRequest {
  const nf = d.features.length || (layoutInfo(d.layout).features ? MAX_FEATURES : 0);
  return {
    system: [
      'Sen bir Türk sigorta acentesi için reklam afişi metni yazan deneyimli bir metin yazarısın.',
      toneInstruction(o.tone),
      'Kurallar:',
      '- Kısa, akılda kalan, güven veren Türkçe. Doğru Türkçe karakterler (ç, ğ, ı, İ, ö, ş, ü).',
      '- "en ucuz", "en uygun fiyat", "en uygun", "kesin ödeme", "garanti", "%100", "bedava", "risksiz", "indirim" ve benzeri vaatler, fiyat, rakam, oran ya da kampanya uydurma YOK.',
      '- Ürün açıklamaları yalnızca verilen bilgilere dayansın; teminat uydurma.',
      '- Müşteri adı ya da kişisel bilgi yok. Emoji yok. Ünlem en fazla bir tane.',
      `- Uzunluk sınırları (karakter): overline ≤ ${LIMITS.overline}, headline ≤ ${LIMITS.headline - 6}, her kart ≤ ${LIMITS.cardText - 15}, her öne çıkan ≤ ${LIMITS.feature - 8}, ctaTitle ≤ ${LIMITS.ctaTitle - 10}, ctaText ≤ ${LIMITS.ctaText - 10}.`,
      '- Yanıt YALNIZCA JSON: {"overline": string, "headline": string, "cards": string[], "features": string[], "ctaTitle": string, "ctaText": string}.',
    ].join('\n'),
    user: [
      o.agencyName ? `Acente: ${o.agencyName}` : '',
      o.brief?.trim() ? `Reklamın konusu / vurgusu: ${o.brief.trim()}` : 'Reklamın konusu: acentenin ürünlerini genel olarak tanıtan bir afiş.',
      `Kartlar (sırayla, her biri için bir kısa açıklama yaz; "cards" dizisi ${d.cards.length} eleman olsun):`,
      ...o.products.map((p, i) => `${i + 1}. ${p.title}${p.facts.length ? ` — bilgiler: ${p.facts.slice(0, 4).join(' | ')}` : ''}`),
      nf ? `"features": ${nf} kısa madde (acentenin hizmetini anlatan, 2-4 kelime; ör. "Hızlı teklif ve poliçe").` : '"features": boş dizi.',
      'overline: başlığın üstündeki kısa slogan (2-4 kelime). headline: ana başlık (2-4 kelime, güçlü). ctaTitle: harekete çağrı (ör. "Hemen teklif alın"). ctaText: çağrının altındaki tek cümle.',
      o.previous ? `Önceki metinden farklı yaz. Önceki başlık: "${o.previous.headline}".` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 700,
    json: true,
  };
}

const clip = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').replace(/^["“]|["”]$/g, '').trim().slice(0, max).trim() : '');

/** Yanıtı güvenle ayrıştırır; eksik, bozuk ya da yasaklı ifade içeriyorsa null. */
export function parseAdCopy(text: string, d: AdDesign): AdCopy | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const cards = Array.isArray(j.cards) ? j.cards.map((c: unknown) => clip(c, LIMITS.cardText)) : [];
    const copy: AdCopy = {
      overline: clip(j.overline, LIMITS.overline),
      headline: clip(j.headline, LIMITS.headline),
      cards: d.cards.map((c, i) => cards[i] || c.text),
      features: (Array.isArray(j.features) ? j.features : []).map((f: unknown) => clip(f, LIMITS.feature)).filter(Boolean).slice(0, MAX_FEATURES),
      ctaTitle: clip(j.ctaTitle, LIMITS.ctaTitle),
      ctaText: clip(j.ctaText, LIMITS.ctaText),
    };
    if (!copy.headline || !copy.ctaTitle) return null;
    const all = [copy.overline, copy.headline, ...copy.cards, ...copy.features, copy.ctaTitle, copy.ctaText].join('\n');
    if (findBannedPhrases(all).length || /\ben\s+uygun\b|\bindirim/i.test(all.toLocaleLowerCase('tr'))) return null;
    return copy;
  } catch {
    return null;
  }
}

/** Yazılan metinleri tasarıma uygular; öne çıkanların simgeleri korunur (yeni satırlara sırayla simge verilir). */
export function applyAdCopy(d: AdDesign, copy: AdCopy): AdDesign {
  const icons: CardIcon[] = ['handshake', 'shield', 'clock', 'users'];
  const features = copy.features.length
    ? copy.features.map((label, i) => ({ icon: d.features[i]?.icon ?? icons[i % icons.length], label }))
    : d.features;
  return {
    ...d,
    overline: copy.overline || d.overline,
    headline: copy.headline,
    cards: d.cards.map((c, i) => ({ ...c, text: copy.cards[i] ?? c.text })),
    features,
    ctaTitle: copy.ctaTitle,
    ctaText: copy.ctaText || d.ctaText,
  };
}
