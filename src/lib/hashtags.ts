/**
 * Hashtag üretimi (kural tabanlı, yapay zekâ kullanmaz; test edilebilir).
 * En fazla 5 etiket (Instagram sınırı), konuyla ilgili olanlar önce: güne özel (2) → sabit → konu (sigorta ürünü) → konum →
 * acente adı → ikinci konu etiketi → diğerleri. Genel dolgu etiketi eklenmez. Gündem etiketi (1) paylaşımdan bir gün önce eklenebilir.
 */

export interface HashtagPrefs {
  /** Her paylaşımda kullanılacaklar (ör. acente adı). */
  fixed: string[];
  /** Bölge etiketleri (ör. Ankara, Sincan). Anma günlerinde de kullanılır. */
  local: string[];
  max: number;
}

export const DEFAULT_HASHTAG_PREFS: HashtagPrefs = { fixed: [], local: [], max: 5 };
/** Gündem etiketleriyle birlikte üst sınır (Instagram gönderi başına 5 hashtag kabul ediyor). */
export const MAX_TOTAL_TAGS = 5;
export const MAX_AGENDA_TAGS = 1;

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

/** Eski sürümün 10 etikete tamamlamak için eklediği genel etiketler (artık eklenmez; eski içeriklerden çıkarılır). */
const FILLER = ['#SigortaAcentesi', '#SigortaBilinci', '#Sigortacılık', '#Bilgilendirme', '#GüvencedeKalın', '#RiskYönetimi', '#SigortaDünyası', '#FarkındalıkGünü'];
const TOPIC_TAGS = new Set(TOPICS.flatMap((x) => x.tags).map((t) => t.toLocaleLowerCase('tr')));

interface TagGroups {
  day: string[];
  fixed: string[];
  topic: string[];
  local: string[];
  agency: string[];
  other: string[];
  generic: string[];
}

/** Gruplardan, konuyla ilgili olanlar önce gelecek şekilde en fazla `max` etiket (tekrarsız). */
function arrange(g: TagGroups, max: number): string[] {
  // Güne özel etiketlerde tarih biçimindekiler ("#24Kasım") sona alınır; adı olan ("#ÖğretmenlerGünü") önce.
  const day = [...g.day.filter((t) => !/^#\d/.test(t)), ...g.day.filter((t) => /^#\d/.test(t))];
  const seq = [day[0], day[1], ...g.fixed, g.topic[0], g.local[0], ...g.agency, g.topic[1], ...day.slice(2), ...g.other, ...g.topic.slice(2), ...g.generic, ...g.local.slice(1)];
  const out: string[] = [];
  for (const t of seq) {
    if (!t) continue;
    if (!out.some((x) => x.toLocaleLowerCase('tr') === t.toLocaleLowerCase('tr'))) out.push(t);
  }
  return out.slice(0, Math.max(1, max));
}

/**
 * Kayıtlı (eski, 10–15 etiketli) etiket listesini sınıra indirir: genel dolgu etiketleri atılır, konuyla ilgili olanlar kalır.
 * İlk etiket güne özel sayılır.
 */
export function reduceTags(tags: string[], ctx: { fixed: string[]; local: string[]; agencyName?: string }, max = MAX_TOTAL_TAGS): string[] {
  const k = (t: string) => t.toLocaleLowerCase('tr');
  const fixed = new Set(ctx.fixed.map((t) => k(toTag(t) ?? t)));
  const local = new Set(ctx.local.map((t) => k(toTag(t) ?? t)));
  const agency = ctx.agencyName ? k(toTag(ctx.agencyName) ?? '') : '';
  const filler = new Set(FILLER.map(k));
  const g: TagGroups = { day: [], fixed: [], topic: [], local: [], agency: [], other: [], generic: [] };
  tags.forEach((t, i) => {
    const key = k(t);
    if (filler.has(key)) return;
    if (fixed.has(key)) g.fixed.push(t);
    else if (local.has(key)) g.local.push(t);
    else if (agency && key === agency) g.agency.push(t);
    else if (TOPIC_TAGS.has(key)) g.topic.push(t);
    else if (key === '#sigorta') g.generic.push(t);
    else if (i === 0) g.day.push(t);
    else g.other.push(t);
  });
  return arrange(g, max);
}

/** Sigorta ürünü etiketleri yalnızca bu kategorilerde; anma, milli ve dini günlerde kullanılmaz. */
const PRODUCT_CATEGORIES = new Set(['sigorta', 'mevsimsel', 'genel', 'ozel', 'sozluk', 'urun']);

export function buildHashtags(input: HashtagInput): string[] {
  const tags = (list: (string | null)[]) => list.filter((t): t is string => !!t);
  const g: TagGroups = { day: [], fixed: [], topic: [], local: [], agency: [], other: [], generic: [] };
  g.day = tags(input.dayTags && input.dayTags.length > 0 ? input.dayTags.map(toTag) : [toTag(input.dayName)]);
  const local = input.prefs.local.length > 0 ? input.prefs.local : (input.addressLocal ?? []);
  g.local = tags(local.map(toTag));
  // Sigorta ürünü etiketleri yalnızca konuyla ilgiliyse; anma, milli ve dini günlerde hiç kullanılmaz.
  const productOk = !input.solemn && PRODUCT_CATEGORIES.has(input.category ?? 'genel');
  if (productOk) {
    const text = `${input.dayName} ${input.description ?? ''}`;
    for (const topic of TOPICS) if (topic.re.test(text)) g.topic.push(...topic.tags);
    g.generic = ['#Sigorta'];
  }
  g.fixed = tags(input.prefs.fixed.map(toTag));
  g.agency = tags([input.agencyName ? toTag(input.agencyName) : null]);
  return arrange(g, Math.min(input.prefs.max, MAX_TOTAL_TAGS));
}

export function parseHashtagPrefs(json: string | null): HashtagPrefs {
  try {
    const j = json ? JSON.parse(json) : {};
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    // Eski ayarlar (10–15) Instagram sınırı nedeniyle 5'e indirilir.
    const max = typeof j.max === 'number' && j.max >= 1 ? Math.min(MAX_TOTAL_TAGS, Math.round(j.max)) : DEFAULT_HASHTAG_PREFS.max;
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

/** Paylaşım metninin etiket satırı: temel etiketler + gündem etiketi, toplam 5'i geçmez (gündem korunur). */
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

/**
 * Gündem konusunun kendi etiketi (ör. "GTA 6" → #GTA6, "Galatasaray - Fenerbahçe" → #GalatasarayFenerbahçe).
 * Haber başlığı gibi uzun konularda (4 kelimeden fazla ya da 28 karakterden uzun) etiket üretilmez; yasaklı ifade içeremez.
 */
export function trendHashtag(title: string): string | null {
  const words = title.replace(/['’`]/g, '').split(/[^0-9A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû]+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return null;
  const tag = toTag(title);
  if (!tag || tag.length > 29) return null;
  return tag;
}
