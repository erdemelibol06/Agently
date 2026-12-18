/**
 * Gündem: Google'ın Türkiye günlük gündem listesi (RSS) + Google Haberler aramaları (ülke geneli, acentenin şehri,
 * şehit haberleri, okul/kar tatili, hava ve afet). Ücretsiz, anahtarsız.
 * Bu dosya hiçbir şey içe aktarmaz: hem uygulama hem de GitHub üzerindeki
 * ücretsiz zamanlanmış görev (scripts/gundem-bildirim.mjs) aynı kodu kullanır.
 */

export const TRENDS_URL = 'https://trends.google.com/trending/rss?geo=TR';

export interface Trend {
  /** Küçük harfli, sade kimlik (tekrar bildirim olmasın diye). */
  id: string;
  title: string;
  /** Yaklaşık arama sayısı (ör. "20K+" → 20000). */
  traffic: number;
  newsTitle: string;
  newsSource: string;
  kind: TrendKind;
  /** Siyaset, ölüm, suç gibi bir sigorta acentesinin paylaşmaması gereken konu. */
  sensitive: boolean;
  /** Haberin bağlantısı (Google Haberler kaynaklı konularda). */
  link?: string;
  /** Haber zamanı (ISO). */
  publishedAt?: string;
  /** Hangi akıştan geldiği ("sondakika": seçilen haber sitesinin son dakika akışı). */
  feed?: string;
}

export type TrendKind = 'spor' | 'afet' | 'genel' | 'sehit' | 'tatil' | 'ekonomi' | 'trafik' | 'sigorta' | 'kultur';

/** Bildirim için en düşük arama sayısı. */
export const MIN_TRAFFIC = 20000;
/** Bir kontrolde en fazla bu kadar bildirim. */
export const MAX_NOTIFY = 3;

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();

const tag = (xml: string, name: string): string => {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? decode(m[1]) : '';
};

export function parseTraffic(text: string): number {
  const m = /([\d.,]+)\s*([KkMmBb])?/.exec(text.replace(/\s/g, ''));
  if (!m) return 0;
  const n = Number(m[1].replace(/[.,]/g, ''));
  const mult = m[2] ? ({ k: 1e3, m: 1e6, b: 1e3 } as Record<string, number>)[m[2].toLowerCase()] : 1;
  return Number.isFinite(n) ? n * mult : 0;
}

export function trendId(title: string): string {
  return title
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9çğıöşü]+/g, ' ')
    .trim();
}

/** Kelime başı eşleşmesi (Türkçe harfler dâhil); metin önce Türkçe küçük harfe çevrilir. */
const words = (list: string[]) => new RegExp(`(^|[^\\p{L}])(${list.join('|')})`, 'u');

const SPORT = words(['maç', 'gol', 'şampiyon', 'lig', 'derbi', 'milli takım', 'a milli', 'kupa', 'uefa', 'fifa', 'galatasaray', 'fenerbahçe', 'beşiktaş', 'trabzonspor', 'basketbol', 'voleybol', 'euroleague', 'final', 'turnuva', 'olimpiyat', ' vs ']);
const DISASTER = words(['deprem', 'sel ', 'sel$', 'taşkın', 'yangın', 'fırtına', 'kar yağışı', 'dolu ', 'hortum', 'heyelan', 'kuvvetli yağış', 'sağanak', 'afad', 'kandilli']);
const SENSITIVE = words([
  'öldü', 'ölüm', 'ölen', 'hayatını kaybet', 'vefat', 'cinayet', 'öldürül', 'intihar', 'tecavüz', 'taciz', 'istismar', 'gözaltı', 'tutuklan',
  'saldırı', 'terör', 'bomba', 'savaş', 'seçim', 'anket', 'cumhurbaşkanı', 'bakan', 'milletvekili', 'parti', 'chp', 'akp', 'mhp', 'meclis',
  'mahkeme', 'dava', 'skandal', 'bahis', 'kumar', 'iddaa',
]);

const MARTYR = words(['şehit', 'şehadet']);
const INSURANCE = words(['sigorta', 'dask', 'seddk', 'kasko', 'poliçe', 'hasar tespit', 'tramer']);
const TRAFFIC = words(['trafik', 'trafiğe', 'yol kapa', 'yolu kapa', 'kara yolu', 'karayolu', 'otoyol', 'köprü', 'zincir', 'buzlanma', 'yol durumu', 'ehliyet', 'muayene', 'egm', 'hız sınırı', 'radar']);
const ECONOMY = words(['akaryakıt', 'benzin', 'motorin', 'lpg', 'zam(?!an)', 'indirim', 'asgari ücret', 'enflasyon', 'faiz', 'dolar', 'euro', 'altın', 'kira(?!z)', 'emekli', 'memur maaş', 'vergi', 'otv', 'kredi', 'tüik', 'merkez bankası']);
/** Popüler kültür: oyun, film, dizi, konser, viral içerik. */
const POP = words([
  'oyun', 'oyunu', 'gta', 'playstation', 'ps5', 'ps6', 'xbox', 'nintendo', 'steam', 'konsol', 'fragman', 'vizyon', 'gişe', 'sinema', 'film', 'dizi', 'sezon', 'netflix',
  'disney', 'prime video', 'oscar', 'altın küre', 'konser', 'albüm', 'şarkı', 'klip', 'eurovision', 'festival', 'tiktok', 'viral', 'akım', 'youtuber', 'yayıncı', 'çıkış tarihi',
]);
const HOLIDAY_WORDS = words(['kar tatili', 'okullar tatil', 'okulların tatil', 'tatil edildi', 'tatil ilan', 'okullar yarın', 'okul tatil', 'uzaktan eğitim']);
/** "eğitime ara verildi", "eğitim öğretime 1 gün ara", "eğitime iki gün ara" */
const HOLIDAY_BREAK = /eğitim(e|i)?\s+(öğretime\s+)?((\d+|bir|iki|üç)\s+gün(lük)?\s+)?ara\b/u;
const HOLIDAY = { test: (t: string) => HOLIDAY_WORDS.test(t) || HOLIDAY_BREAK.test(t) };

const lower = (s: string) => s.replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');

export function classifyTrend(title: string, news = ''): { kind: TrendKind; sensitive: boolean } {
  const text = `${lower(title)} ${lower(news)} `;
  // Şehit haberleri anma/taziye paylaşımı içindir; "hassas" sayılmaz (ama ton saygılı, satış dili yok).
  if (MARTYR.test(text)) return { kind: 'sehit', sensitive: false };
  if (HOLIDAY.test(text)) return { kind: 'tatil', sensitive: false };
  const kind: TrendKind = DISASTER.test(text)
    ? 'afet'
    : SPORT.test(text)
      ? 'spor'
      : INSURANCE.test(text)
        ? 'sigorta'
        : TRAFFIC.test(text)
          ? 'trafik'
          : POP.test(text)
            ? 'kultur'
            : ECONOMY.test(text)
              ? 'ekonomi'
              : 'genel';
  return { kind, sensitive: SENSITIVE.test(text) };
}

/* ---------- Kişiselleştirme: konular ve şehir ---------- */

export type TrendTopic = 'sondakika' | 'ulke' | 'sehir' | 'sehit' | 'tatil' | 'hava' | 'trafik' | 'ekonomi' | 'sigorta' | 'spor' | 'kultur';

export const TOPIC_LABELS: Record<TrendTopic, string> = {
  sondakika: 'Son dakika',
  ulke: 'Ülke geneli',
  sehir: 'Şehrim',
  sehit: 'Şehit haberleri',
  tatil: 'Okul / kar tatili',
  hava: 'Hava ve afet',
  trafik: 'Trafik ve yol',
  ekonomi: 'Ekonomi ve fiyatlar',
  sigorta: 'Sigorta sektörü',
  spor: 'Spor',
  kultur: 'Popüler kültür',
};

/** Son dakika haberlerinin alınacağı site. Siteye ulaşılamazsa Google Haberler kullanılır. */
export type BreakingSource = 'trt' | 'aa' | 'ntv' | 'google';

export const BREAKING_SOURCES: Record<BreakingSource, { name: string; url: string }> = {
  trt: { name: 'TRT Haber', url: 'https://www.trthaber.com/sondakika_articles.rss' },
  aa: { name: 'Anadolu Ajansı', url: 'https://www.aa.com.tr/tr/rss/default?cat=guncel' },
  ntv: { name: 'NTV', url: 'https://www.ntv.com.tr/son-dakika.rss' },
  google: { name: 'Google Haberler', url: 'https://news.google.com/rss/search?q=%22son+dakika%22+when:3h&hl=tr&gl=TR&ceid=TR:tr' },
};

/** Son dakika sayılma süresi: bundan eski haberler son dakika bölümünde gösterilmez. */
export const BREAKING_HOURS = 6;

export interface TrendPrefs {
  city: string;
  topics: TrendTopic[];
  breakingSource: BreakingSource;
}

/** Ekranlardaki konu sırası (Gündem ve kurulum sihirbazı). */
export const TOPIC_ORDER: TrendTopic[] = ['sondakika', 'sehir', 'tatil', 'sehit', 'hava', 'trafik', 'ekonomi', 'sigorta', 'kultur', 'ulke', 'spor'];

/** Gündem ekranında konu içindeki alt başlıklar (haber türü) ve sırası. */
export const KIND_LABELS: Record<TrendKind, string> = {
  tatil: 'Okul / kar tatili',
  sehit: 'Şehit',
  afet: 'Hava / afet',
  trafik: 'Trafik',
  ekonomi: 'Ekonomi',
  sigorta: 'Sigorta',
  spor: 'Spor',
  kultur: 'Popüler kültür',
  genel: 'Genel',
};
export const KIND_ORDER: TrendKind[] = ['tatil', 'sehit', 'afet', 'trafik', 'ekonomi', 'sigorta', 'spor', 'kultur', 'genel'];

/**
 * Gündem bölümleri: her konu için haberleri (son dakika için `breaking`). `dedupe`: bir haber yalnızca
 * sıradaki ilk konusunda gösterilir ("Tümü" görünümü). Boş konular atlanır.
 */
export function trendSections<T extends { id: string; topics: TrendTopic[] }>(topics: readonly TrendTopic[], breaking: readonly T[], visible: readonly T[], dedupe: boolean): { topic: TrendTopic; items: T[] }[] {
  const seen = new Set<string>();
  const out: { topic: TrendTopic; items: T[] }[] = [];
  for (const topic of topics) {
    const all = topic === 'sondakika' ? breaking : visible.filter((x) => x.topics.includes(topic));
    const items = dedupe ? all.filter((x) => !seen.has(x.id)) : [...all];
    items.forEach((x) => seen.add(x.id));
    if (items.length > 0) out.push({ topic, items });
  }
  return out;
}

/** Bölüm içi alt başlıklar: haber türüne göre, `KIND_ORDER` sırasıyla; boş türler atlanır. */
export function kindGroups<T extends { kind: TrendKind }>(items: readonly T[]): { kind: TrendKind; label: string; items: T[] }[] {
  return KIND_ORDER.map((kind) => ({ kind, label: KIND_LABELS[kind], items: items.filter((x) => x.kind === kind) })).filter((g) => g.items.length > 0);
}

/** Şehir adına bulunma eki, ses uyumuyla: Ankara'da, İzmir'de, Sivas'ta, Kocaeli'nde değil Kocaeli'de. */
export function inCity(city: string): string {
  const c = city.trim();
  const low = c.toLocaleLowerCase('tr-TR');
  const vowels = low.match(/[aıoueiöü]/g);
  const last = vowels ? vowels[vowels.length - 1] : 'a';
  const v = 'aıou'.includes(last) ? 'a' : 'e';
  const d = /[fstkçşhp]$/.test(low) ? 't' : 'd';
  return `${c}'${d}${v}`;
}

/** Konunun kısa açıklaması (anahtarların alt yazısı). */
export function topicHint(k: TrendTopic, city: string, breakingName: string, breakingHours: number): string {
  const inC = inCity(city);
  return {
    sondakika: `${breakingName} son dakika haberleri (son ${breakingHours} saat)`,
    trafik: `${inC} kapanan yollar, buzlanma, trafik düzenlemeleri`,
    ekonomi: 'Akaryakıt, asgari ücret, enflasyon, emekli maaşı',
    sigorta: 'DASK, kasko, trafik sigortası ve sektör haberleri',
    sehir: `${city} ile ilgili haberler`,
    tatil: `${inC} okulların tatil edilmesi (kar tatili vb.)`,
    sehit: 'Anma ve başsağlığı paylaşımı için',
    hava: `${inC} kar, fırtına, sel, deprem uyarıları`,
    ulke: 'Türkiye genelinde öne çıkan konular',
    spor: 'Maç galibiyetleri, milli maçlar',
    kultur: 'Oyun, film, dizi, konser, viral; sigortaya bağlayan 3 paylaşım fikri',
  }[k];
}

export const DEFAULT_TREND_PREFS: TrendPrefs = {
  city: 'Ankara',
  topics: ['sondakika', 'ulke', 'sehir', 'sehit', 'tatil', 'hava', 'trafik', 'ekonomi', 'sigorta', 'spor', 'kultur'],
  breakingSource: 'trt',
};

const ALL_TOPICS = Object.keys(TOPIC_LABELS) as TrendTopic[];
/** Sonradan eklenen konular (eski ayarlara otomatik eklenir). */
const NEW_TOPICS: TrendTopic[] = ['sondakika', 'trafik', 'ekonomi', 'sigorta', 'kultur'];

/** Ayarın kaydedilecek hâli (`known`: yeni konular eklendikten sonra kaydedildiğini belirtir). */
export function serializeTrendPrefs(p: TrendPrefs): string {
  return JSON.stringify({ city: p.city.trim(), topics: p.topics, breakingSource: p.breakingSource, known: ALL_TOPICS });
}

export function parseTrendPrefs(raw: string | null | undefined): TrendPrefs {
  try {
    const j = raw ? JSON.parse(raw) : null;
    const city = typeof j?.city === 'string' && j.city.trim() ? j.city.trim() : DEFAULT_TREND_PREFS.city;
    let topics = Array.isArray(j?.topics) ? (j.topics as unknown[]).filter((x): x is TrendTopic => ALL_TOPICS.includes(x as TrendTopic)) : DEFAULT_TREND_PREFS.topics;
    // Eski kayıtlarda (yeni konular yokken seçilmiş) yeni konular açık gelir; kullanıcı kapattıysa `known` bunu hatırlar.
    const known = Array.isArray(j?.known) ? (j.known as unknown[]) : null;
    if (Array.isArray(j?.topics)) topics = [...topics, ...NEW_TOPICS.filter((x) => !topics.includes(x) && !(known ?? []).includes(x))];
    const breakingSource = typeof j?.breakingSource === 'string' && j.breakingSource in BREAKING_SOURCES ? (j.breakingSource as BreakingSource) : DEFAULT_TREND_PREFS.breakingSource;
    return { city, topics, breakingSource };
  } catch {
    return DEFAULT_TREND_PREFS;
  }
}

/** Şehir adı başlıkta/haberde geçiyor mu ("Ankara'da", "Ankaralı" dâhil). */
export function mentionsCity(text: string, city: string): boolean {
  const c = lower(city.trim());
  if (!c) return false;
  return new RegExp(`(^|[^\\p{L}])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(lower(text));
}

/** Konunun hangi ilgi alanlarına girdiği. */
export function topicsOf(t: Pick<Trend, 'title' | 'newsTitle' | 'kind' | 'feed'>, city: string): TrendTopic[] {
  const out: TrendTopic[] = [];
  if (t.feed === 'sondakika') out.push('sondakika');
  const local = mentionsCity(`${t.title} ${t.newsTitle}`, city);
  if (t.kind === 'sehit') out.push('sehit');
  if (t.kind === 'tatil') out.push('tatil');
  if (t.kind === 'afet') out.push('hava');
  if (t.kind === 'spor') out.push('spor');
  if (t.kind === 'trafik') out.push('trafik');
  if (t.kind === 'ekonomi') out.push('ekonomi');
  if (t.kind === 'sigorta') out.push('sigorta');
  if (t.kind === 'kultur') out.push('kultur');
  if (local) out.push('sehir');
  if (!local && t.kind !== 'spor' && t.kind !== 'kultur' && t.feed !== 'sondakika') out.push('ulke');
  return out;
}

/** Acenteyi ilgilendirme sırası: şehirdeki tatil > şehit > şehirdeki hava/afet > şehir > ülke geneli. */
export function relevance(t: Pick<Trend, 'title' | 'newsTitle' | 'kind' | 'traffic'>, city: string): number {
  const local = mentionsCity(`${t.title} ${t.newsTitle}`, city);
  if (t.kind === 'tatil') return local ? 100 : 40;
  if (t.kind === 'sehit') return 90;
  if (t.kind === 'afet') return local ? 80 : 50;
  if (t.kind === 'trafik' && local) return 70;
  if (local) return 60;
  if (t.kind === 'sigorta') return 55;
  if (t.kind === 'kultur') return t.traffic >= 50000 ? 50 : 42;
  if (t.kind === 'ekonomi') return 35;
  return t.traffic >= 100000 ? 45 : t.traffic > 0 ? 30 : 20;
}

/* ---------- Google Haberler ---------- */

export const NEWS_TOP_URL = 'https://news.google.com/rss?hl=tr&gl=TR&ceid=TR:tr';
export const newsSearchUrl = (q: string) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=tr&gl=TR&ceid=TR:tr`;

export interface NewsFeed {
  topic: TrendTopic;
  url: string;
  /** Başlıkta şehir adı geçmeli mi (Google gövdede geçenleri de getirir). */
  needCity?: boolean;
  /** Başlık/haber bu türde olmalı. */
  needKind?: TrendKind[];
}

/** Açık konulara göre okunacak haber akışları. */
export function newsFeeds(prefs: TrendPrefs): NewsFeed[] {
  const c = prefs.city.trim();
  const on = (t: TrendTopic) => prefs.topics.includes(t);
  const list: NewsFeed[] = [];
  if (on('ulke')) list.push({ topic: 'ulke', url: NEWS_TOP_URL });
  if (on('sehir') && c) list.push({ topic: 'sehir', url: newsSearchUrl(`"${c}" when:1d`), needCity: true });
  if (on('sehit')) list.push({ topic: 'sehit', url: newsSearchUrl('şehit when:2d'), needKind: ['sehit'] });
  if (on('tatil') && c) list.push({ topic: 'tatil', url: newsSearchUrl(`${c} ("kar tatili" OR "okullar tatil" OR "eğitime ara" OR "tatil edildi") when:2d`), needCity: true, needKind: ['tatil'] });
  if (on('hava') && c) list.push({ topic: 'hava', url: newsSearchUrl(`${c} (meteoroloji OR "kar yağışı" OR fırtına OR sağanak OR deprem OR sel) when:1d`), needCity: true, needKind: ['afet'] });
  if (on('trafik') && c) list.push({ topic: 'trafik', url: newsSearchUrl(`${c} (trafik OR "trafiğe kapatıldı" OR "yol kapandı" OR buzlanma OR zincir) when:1d`), needCity: true, needKind: ['trafik', 'afet'] });
  if (on('ekonomi')) list.push({ topic: 'ekonomi', url: newsSearchUrl('(akaryakıt OR benzin OR motorin OR "asgari ücret" OR enflasyon OR emekli) when:1d'), needKind: ['ekonomi'] });
  if (on('kultur')) list.push({ topic: 'kultur', url: newsSearchUrl('(fragman OR "çıkış tarihi" OR vizyon OR konser OR "yeni sezon" OR viral OR oyun) when:1d'), needKind: ['kultur'] });
  if (on('sigorta')) list.push({ topic: 'sigorta', url: newsSearchUrl('(sigorta OR DASK OR kasko OR "trafik sigortası") when:2d'), needKind: ['sigorta'] });
  return list;
}

/** Google Haberler RSS'i: "Başlık - Kaynak" biçimindeki başlıklar ayrılır; eski (2 günden) haberler atlanır. */
export function parseNewsRss(xml: string, feed: Pick<NewsFeed, 'needCity' | 'needKind'> = {}, city = '', now: Date = new Date()): Trend[] {
  const out: Trend[] = [];
  const seen = new Set<string>();
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1];
    const source = tag(item, 'source');
    let title = tag(item, 'title');
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3)).trim();
    if (!title) continue;
    const pub = new Date(tag(item, 'pubDate'));
    if (!Number.isNaN(pub.getTime()) && now.getTime() - pub.getTime() > 2 * 24 * 3600_000) continue;
    if (feed.needCity && !mentionsCity(title, city)) continue;
    const c = classifyTrend(title);
    if (feed.needKind && !feed.needKind.includes(c.kind)) continue;
    const id = `haber ${trendId(title)}`.slice(0, 120);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      traffic: 0,
      newsTitle: '',
      newsSource: source,
      link: tag(item, 'link') || undefined,
      publishedAt: Number.isNaN(pub.getTime()) ? undefined : pub.toISOString(),
      ...c,
    });
  }
  return out;
}

const attr = (xml: string, name: string, a: string): string => {
  const m = new RegExp(`<${name}[^>]*\\s${a}="([^"]*)"`).exec(xml);
  return m ? decode(m[1]) : '';
};
const stripHtml = (s: string) => decode(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Herhangi bir haber sitesinin RSS ya da Atom akışı (son dakika). Başlık, bağlantı, zaman ve kısa özet alınır;
 * `maxHours`ten eski haberler atlanır. Google Haberler biçimindeki "Başlık - Kaynak" başlıkları ayrılır.
 */
export function parseFeed(xml: string, sourceName: string, now: Date = new Date(), maxHours = BREAKING_HOURS): Trend[] {
  const out: Trend[] = [];
  const seen = new Set<string>();
  const blocks = [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g), ...xml.matchAll(/<entry[\s>]([\s\S]*?)<\/entry>/g)];
  for (const m of blocks) {
    const item = m[1];
    const source = tag(item, 'source') || sourceName;
    let title = stripHtml(tag(item, 'title'));
    if (title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3)).trim();
    title = title.replace(/^son dak[iİ]ka[:!\s-]*\s*/i, '').trim();
    if (!title) continue;
    const rawDate = tag(item, 'pubDate') || tag(item, 'published') || tag(item, 'updated') || tag(item, 'dc:date');
    const pub = new Date(rawDate);
    const hasDate = !Number.isNaN(pub.getTime());
    if (hasDate && now.getTime() - pub.getTime() > maxHours * 3600_000) continue;
    const link = tag(item, 'link') || attr(item, 'link', 'href') || tag(item, 'guid');
    let summary = stripHtml(tag(item, 'description') || tag(item, 'summary') || tag(item, 'content'));
    if (summary.toLocaleLowerCase('tr-TR').startsWith(title.toLocaleLowerCase('tr-TR'))) summary = summary.slice(title.length).replace(/^[\s.,:;!-]+/, '').trim();
    if (summary.length > 220) summary = `${summary.slice(0, 217).replace(/\s+\S*$/, '')}…`;
    const id = `sondakika ${trendId(title)}`.slice(0, 120);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      traffic: 0,
      newsTitle: summary,
      newsSource: source,
      link: /^https?:\/\//.test(link) ? link : undefined,
      publishedAt: hasDate ? pub.toISOString() : undefined,
      feed: 'sondakika',
      ...classifyTrend(title, summary),
    });
  }
  return out.sort((a, b) => ((a.publishedAt ?? '') < (b.publishedAt ?? '') ? 1 : -1));
}

const wordSet = (s: string) => new Set(lower(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));

/** Aynı olayın farklı sitelerdeki haberleri tek konuya iner (kelime benzerliği). İlk gelen kalır. */
export function dedupeStories<T extends Pick<Trend, 'title'>>(list: T[], threshold = 0.5): T[] {
  const kept: { item: T; words: Set<string> }[] = [];
  for (const item of list) {
    const w = wordSet(item.title);
    const dup = kept.some((k) => {
      const inter = [...w].filter((x) => k.words.has(x)).length;
      const union = new Set([...w, ...k.words]).size;
      return union > 0 && inter / union >= threshold;
    });
    if (!dup) kept.push({ item, words: w });
  }
  return kept.map((k) => k.item);
}

/**
 * Haberlerden bildirime değer olanlar: şehirdeki okul/kar tatili, şehit haberi, şehirdeki hava/afet uyarısı.
 * Aynı türden günde bir bildirim (anahtar "tür:gün"); `seen` bu anahtarları tutar.
 */
export function pickNewsAlerts(news: Trend[], prefs: TrendPrefs, seen: Set<string>, now: Date = new Date()): { key: string; item: Trend }[] {
  const day = new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
  const out: { key: string; item: Trend }[] = [];
  const on = (t: TrendTopic) => prefs.topics.includes(t);
  for (const n of news) {
    if (n.sensitive) continue;
    const local = mentionsCity(n.title, prefs.city);
    const type = n.kind === 'tatil' && local && on('tatil') ? 'tatil' : n.kind === 'sehit' && on('sehit') ? 'sehit' : n.kind === 'afet' && local && on('hava') ? 'afet' : null;
    if (!type) continue;
    const key = `${type}:${day}`;
    if (seen.has(key) || out.some((o) => o.key === key)) continue;
    out.push({ key, item: n });
  }
  const order = ['tatil', 'sehit', 'afet'];
  return out.sort((a, b) => order.indexOf(a.key.split(':')[0]) - order.indexOf(b.key.split(':')[0]));
}

/** RSS metninden gündem listesini çıkarır (bozuk öğeler atlanır). */
export function parseTrendsRss(xml: string): Trend[] {
  const out: Trend[] = [];
  const seen = new Set<string>();
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1];
    const title = tag(item, 'title');
    if (!title) continue;
    const id = trendId(title);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const firstNews = /<ht:news_item>([\s\S]*?)<\/ht:news_item>/.exec(item)?.[1] ?? '';
    const newsTitle = tag(firstNews, 'ht:news_item_title');
    const c = classifyTrend(title, newsTitle);
    out.push({
      id,
      title,
      traffic: parseTraffic(tag(item, 'ht:approx_traffic')),
      newsTitle,
      newsSource: tag(firstNews, 'ht:news_item_source'),
      ...c,
    });
  }
  return out.sort((a, b) => b.traffic - a.traffic);
}

/** Bildirime değer, daha önce bildirilmemiş konular (en çok aranandan başlayarak). */
export function pickNotable(trends: Trend[], alreadySeen: Set<string>, minTraffic = MIN_TRAFFIC, max = MAX_NOTIFY): Trend[] {
  return trends.filter((t) => !t.sensitive && t.traffic >= minTraffic && !alreadySeen.has(t.id)).slice(0, max);
}

/** Türkiye saatiyle gece (23:00–08:00) bildirim gönderilmez. Okul/kar tatili sabah erken (06:00'dan) bildirilir. */
export function isQuietHour(now: Date, kind?: TrendKind): boolean {
  const h = (now.getUTCHours() + 3) % 24;
  if (kind === 'tatil') return h >= 23 || h < 6;
  return h >= 23 || h < 8;
}

export function trafficLabel(n: number): string {
  if (n >= 1e6) return `${Math.round(n / 1e5) / 10} milyon+ arama`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} bin+ arama`;
  return n > 0 ? `${n}+ arama` : '';
}

/** Gündem konusundan içerik hazırlarken yapay zekâya verilecek açıklama. */
export function trendNote(t: Pick<Trend, 'title' | 'newsTitle' | 'kind' | 'feed'>, tone: TrendTone): string {
  const toneText = {
    kutlama: 'Ton: tebrik ve sevinç paylaşımı (ör. maç galibiyeti, başarı).',
    bilgi: 'Ton: bilgilendirici ve samimi; konuyu sigorta bilinciyle nazikçe ilişkilendir.',
    gecmis: 'Ton: geçmiş olsun dileği; ciddi, saygılı ve sakin; satış dili kullanma.',
    taziye: 'Ton: şehitlerimizi anma ve ailelerine başsağlığı; ağırbaşlı, kısa ve saygılı. Satış dili, ürün adı, kampanya, emoji YOK. Şehidin adı ya da kişisel bilgisi yazılmaz.',
    duyuru: 'Ton: bilgilendirici duyuru; haberi kısa ve net aktar (ör. okulların tatil olması, yolun kapanması), yollarda dikkatli olunmasını hatırlat, güvenli sürüş öner. Satış dili yok; kesin olmayan bilgi (tarih, kapsam) ekleme.',
  }[tone];
  return [
    `Gündem konusu: ${t.title}.`,
    t.newsTitle ? `Haber ayrıntısı: ${t.newsTitle}.` : '',
    toneText,
    t.kind === 'kultur' ? POP_RULE : '',
    t.feed === 'sondakika' ? 'Son dakika haberi: yalnızca haberde yazanı kullan; sayı, isim, yer ya da tahmin ekleme; "gelişmeleri takip ediyoruz" gibi sakin bir dil kullan; panik ve abartı yok.' : '',
    'Kulüp arması, logo, gerçek kişi kullanma.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Popüler kültür paylaşımlarının sınırları (telif ve hassasiyet). */
export const POP_RULE =
  'Popüler kültür konusu: oyunun/filmin/dizinin adı yalnızca metinde geçebilir; logosu, karakteri, afişi, ekran görüntüsü, sloganı ya da müziği kullanılmaz, görsel yalnızca havasını çağrıştırır. Konuyu sigortayla akıllıca ve doğal bir köprüyle bağla; yapımın kendisi hakkında doğrulanmamış bilgi (çıkış tarihi, fiyat) yazma.';

/** Popüler kültür önerileri bu süre içinde kullanılmazsa arşive düşer. */
export const POP_EXPIRE_HOURS = 48;

/** Popüler kültür konusu 48 saat içinde kullanılmadıysa arşivlenir (listede "Süresi geçenler"e iner). */
export function isExpiredPop(t: Pick<Trend, 'kind'> & { firstSeen: string; status?: string }, now = Date.now()): boolean {
  return t.kind === 'kultur' && t.status !== 'used' && Date.parse(t.firstSeen) < now - POP_EXPIRE_HOURS * 3600_000;
}

/** Bildirim için popüler kültür konuları: hassas olmayan, yeterince aranan, daha önce bildirilmemiş (en fazla `max`). */
export function pickPopAlerts(trends: Trend[], seen: Set<string>, minTraffic = MIN_TRAFFIC, max = 1): Trend[] {
  return trends.filter((t) => t.kind === 'kultur' && !t.sensitive && t.traffic >= minTraffic && !seen.has(`kultur:${t.id}`)).slice(0, max);
}

export type TrendTone = 'kutlama' | 'bilgi' | 'gecmis' | 'taziye' | 'duyuru';

export function defaultTone(kind: TrendKind): TrendTone {
  return kind === 'spor' ? 'kutlama' : kind === 'afet' ? 'gecmis' : kind === 'sehit' ? 'taziye' : kind === 'tatil' || kind === 'trafik' ? 'duyuru' : 'bilgi';
}
