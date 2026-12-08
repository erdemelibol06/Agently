/**
 * Hashtag üretimi (kural tabanlı, yapay zekâ kullanmaz; test edilebilir).
 * Sıra: güne özel → konum (her zaman) → konuya göre sigorta etiketleri → sabit → acente adı → genel dolgu.
 * Plan: toplam 10–15 etiket; gündem etiketleri (3–5) paylaşımdan bir gün önce ayrıca eklenir.
 */

export interface HashtagPrefs {
  /** Her paylaşımda kullanılacaklar (ör. acente adı). */
  fixed: string[];
  /** Bölge etiketleri (ör. Ankara, Sincan). Anma günlerinde de kullanılır. */
  local: string[];
  max: number;
}

export const DEFAULT_HASHTAG_PREFS: HashtagPrefs = { fixed: [], local: [], max: 12 };
/** Gündem etiketleriyle birlikte üst sınır. */
export const MAX_TOTAL_TAGS = 15;
export const MIN_TAGS = 10;
export const MAX_AGENDA_TAGS = 5;

export interface HashtagInput {
  dayName: string;
  category?: string;
  description?: string;
  solemn?: boolean;
  dayTags?: string[];
  agencyName?: string;
  prefs: HashtagPrefs;
  /** Ayarlarda konum etiketi yoksa profil adresinden çıkarılanlar. */
  addressLocal?: string[];
}

/** "Atatürk'ü Anma Günü" → "#AtatürküAnmaGünü"; boşsa null. */
export function toTag(text: string): string | null {
  const words = text
    .replace(/^#/, '')
    .replace(/['’`]/g, '')
    .split(/[^0-9A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû]+/)
    .filter(Boolean);
  if (words.length === 0) return null;
  const body = words.map((w) => w.charAt(0).toLocaleUpperCase('tr') + w.slice(1)).join('');
  return body.length > 1 ? `#${body}` : null;
}

/** Kullanıcının yazdığı "Ankara, #Sincan  Etimesgut" gibi metni etiket listesine çevirir. */
export function parseTagList(text: string): string[] {
  return text
    .split(/[,\n]+|\s+(?=#)|\s{2,}/)
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((s) => (s.includes('#') ? s.split(/\s+/) : [s]))
    .map(toTag)
    .filter((t): t is string => !!t);
}

const TOPICS: { re: RegExp; tags: string[] }[] = [
  { re: /deprem|dask/i, tags: ['#DASK', '#KonutSigortası'] },
  { re: /trafik|kasko|araç|lastik/i, tags: ['#TrafikSigortası', '#Kasko'] },
  { re: /sağlık|kanser/i, tags: ['#SağlıkSigortası', '#TamamlayıcıSağlık'] },
  { re: /seyahat|tatil/i, tags: ['#SeyahatSağlıkSigortası'] },
  { re: /yangın|itfaiye/i, tags: ['#KonutSigortası', '#İşyeriSigortası'] },
  { re: /hayat sigortası|bes\b|birikim|tasarruf/i, tags: ['#HayatSigortası', '#BES'] },
  { re: /tekne|yat\b|denizcilik/i, tags: ['#YatSigortası'] },
  { re: /okul|ferdi kaza|eğitim sigortası/i, tags: ['#FerdiKazaSigortası'] },
  { re: /afet|sivil savunma/i, tags: ['#DASK', '#KonutSigortası'] },
];

const FILLER = ['#SigortaAcentesi', '#SigortaBilinci', '#Sigortacılık', '#Bilgilendirme', '#GüvencedeKalın', '#RiskYönetimi', '#SigortaDünyası', '#FarkındalıkGünü'];

/** Sigorta ürünü etiketleri yalnızca bu kategorilerde; anma, milli ve dini günlerde kullanılmaz. */
const PRODUCT_CATEGORIES = new Set(['sigorta', 'mevsimsel', 'genel', 'ozel', 'sozluk', 'urun']);

export function buildHashtags(input: HashtagInput): string[] {
  const out: string[] = [];
  const add = (t: string | null) => {
    if (!t) return;
    const key = t.toLocaleLowerCase('tr');
    if (!out.some((x) => x.toLocaleLowerCase('tr') === key)) out.push(t);
  };

  if (input.dayTags && input.dayTags.length > 0) input.dayTags.forEach((t) => add(toTag(t)));
  else add(toTag(input.dayName));

  const local = input.prefs.local.length > 0 ? input.prefs.local : (input.addressLocal ?? []);
  local.forEach((t) => add(toTag(t)));

  const productOk = !input.solemn && PRODUCT_CATEGORIES.has(input.category ?? 'genel');
  if (productOk) {
    const text = `${input.dayName} ${input.description ?? ''}`;
    for (const topic of TOPICS) if (topic.re.test(text)) topic.tags.forEach(add);
    add('#Sigorta');
  }

  input.prefs.fixed.forEach((t) => add(toTag(t)));
  if (input.agencyName) add(toTag(input.agencyName));

  // 10 etikete tamamlama: yalnızca satış dışı, genel bilgilendirme etiketleri; anma/milli/dini günlerde yapılmaz.
  if (productOk) for (const t of FILLER) if (out.length < MIN_TAGS) add(t);

  return out.slice(0, Math.max(1, Math.min(input.prefs.max, MAX_TOTAL_TAGS)));
}

export function parseHashtagPrefs(json: string | null): HashtagPrefs {
  try {
    const j = json ? JSON.parse(json) : {};
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const max = typeof j.max === 'number' && j.max >= 3 && j.max <= 30 ? Math.round(j.max) : DEFAULT_HASHTAG_PREFS.max;
    return { fixed: list(j.fixed), local: list(j.local), max };
  } catch {
    return { ...DEFAULT_HASHTAG_PREFS };
  }
}

const NEIGHBORHOOD = /([A-Za-zÇĞİÖŞÜçğıöşüÂâÎî]+(?:\s[A-Za-zÇĞİÖŞÜçğıöşüÂâÎî]+)?)\s+(?:Mahallesi|Mah\.?|Mh\.?)(?=[\s,.]|$)/giu;
const DISTRICT_CITY = /([A-Za-zÇĞİÖŞÜçğıöşüÂâÎî]+)\s*\/\s*([A-Za-zÇĞİÖŞÜçğıöşüÂâÎî]+)/gu;

const titleCase = (w: string) => w.toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g, (_, sp: string, c: string) => sp + c.toLocaleUpperCase('tr'));

/**
 * Adreslerden konum etiketi önerir: "Yenikent Mah. ... Sincan/Ankara" → Yenikent, Sincan, Ankara.
 * Etiketi ayarlarda boş bırakan kullanıcıda varsayılan olarak kullanılır.
 */
export function suggestLocalTags(addresses: string[]): string[] {
  const out: string[] = [];
  const add = (w: string) => {
    const v = titleCase(w.trim());
    if (v.length > 1 && !out.some((x) => x.toLocaleLowerCase('tr') === v.toLocaleLowerCase('tr'))) out.push(v);
  };
  for (const a of addresses) {
    if (!a) continue;
    const places: string[] = [];
    for (const m of a.matchAll(DISTRICT_CITY)) places.push(m[1], m[2]);
    // Sıra: mahalle → ilçe → il
    for (const m of a.matchAll(NEIGHBORHOOD)) add(m[1]);
    places.forEach(add);
  }
  return out.slice(0, 6);
}

/** Paylaşım metninin etiket satırı: temel etiketler + gündem etiketleri, toplam 15'i geçmez (gündem korunur). */
export function mergeTags(base: string, agenda: string): string {
  const a = parseTagList(agenda).slice(0, MAX_AGENDA_TAGS);
  const seen = new Set(a.map((t) => t.toLocaleLowerCase('tr')));
  const b = parseTagList(base).filter((t) => !seen.has(t.toLocaleLowerCase('tr')));
  return [...b.slice(0, Math.max(0, MAX_TOTAL_TAGS - a.length)), ...a].join(' ');
}

/**
 * Hashtag sınırına indirir: metindeki hashtagler sayılır, kalan hakka göre etiketlerin (gündem etiketleri dahil)
 * ilk `max - metindekiler` tanesi kalır. Yeni hashtag alanı döner (gündem etiketleri bu alana katılmıştır).
 */
export function trimTagsToLimit(p: { body: string; hashtags: string; agendaTags?: string }, max: number): string {
  const inBody = new Set((p.body.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((t) => t.toLocaleLowerCase('tr'))).size;
  const all = parseTagList(p.agendaTags ? mergeTags(p.hashtags, p.agendaTags) : p.hashtags);
  return all.slice(0, Math.max(0, max - inBody)).join(' ');
}
