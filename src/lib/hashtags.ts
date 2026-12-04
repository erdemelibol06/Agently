/**
 * Hashtag üretimi (kural tabanlı, yapay zekâ kullanmaz; test edilebilir).
 * Sıra: güne özel → konuya göre sigorta etiketleri → sabit etiketler → yerel etiketler.
 */

export interface HashtagPrefs {
  /** Her paylaşımda kullanılacaklar (ör. acente adı). */
  fixed: string[];
  /** Bölge etiketleri (ör. Ankara, Sincan). Anma günlerinde de kullanılır. */
  local: string[];
  max: number;
}

export const DEFAULT_HASHTAG_PREFS: HashtagPrefs = { fixed: [], local: [], max: 12 };

export interface HashtagInput {
  dayName: string;
  category?: string;
  description?: string;
  solemn?: boolean;
  dayTags?: string[];
  agencyName?: string;
  prefs: HashtagPrefs;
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

/** Sigorta ürünü etiketleri yalnızca bu kategorilerde; anma, milli ve dini günlerde kullanılmaz. */
const PRODUCT_CATEGORIES = new Set(['sigorta', 'mevsimsel', 'genel', 'ozel', 'sozluk']);

export function buildHashtags(input: HashtagInput): string[] {
  const out: string[] = [];
  const add = (t: string | null) => {
    if (!t) return;
    const key = t.toLocaleLowerCase('tr');
    if (!out.some((x) => x.toLocaleLowerCase('tr') === key)) out.push(t);
  };

  if (input.dayTags && input.dayTags.length > 0) input.dayTags.forEach((t) => add(toTag(t)));
  else add(toTag(input.dayName));

  const productOk = !input.solemn && PRODUCT_CATEGORIES.has(input.category ?? 'genel');
  if (productOk) {
    const text = `${input.dayName} ${input.description ?? ''}`;
    for (const topic of TOPICS) if (topic.re.test(text)) topic.tags.forEach(add);
    add('#Sigorta');
  }

  input.prefs.fixed.forEach((t) => add(toTag(t)));
  if (input.agencyName) add(toTag(input.agencyName));
  input.prefs.local.forEach((t) => add(toTag(t)));

  return out.slice(0, Math.max(1, input.prefs.max));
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
