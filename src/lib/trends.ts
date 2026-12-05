/**
 * Gündem (viral konular): Google'ın Türkiye günlük gündem listesi (RSS).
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
}

export type TrendKind = 'spor' | 'afet' | 'genel';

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

export function classifyTrend(title: string, news = ''): { kind: TrendKind; sensitive: boolean } {
  const text = `${title} ${news} `.replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');
  return {
    kind: DISASTER.test(text) ? 'afet' : SPORT.test(text) ? 'spor' : 'genel',
    sensitive: SENSITIVE.test(text),
  };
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

/** Türkiye saatiyle gece (23:00–08:00) bildirim gönderilmez. */
export function isQuietHour(now: Date): boolean {
  const h = (now.getUTCHours() + 3) % 24;
  return h >= 23 || h < 8;
}

export function trafficLabel(n: number): string {
  if (n >= 1e6) return `${Math.round(n / 1e5) / 10} milyon+ arama`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} bin+ arama`;
  return n > 0 ? `${n}+ arama` : '';
}

/** Gündem konusundan içerik hazırlarken yapay zekâya verilecek açıklama. */
export function trendNote(t: Pick<Trend, 'title' | 'newsTitle' | 'kind'>, tone: TrendTone): string {
  const toneText = {
    kutlama: 'Ton: tebrik ve sevinç paylaşımı (ör. maç galibiyeti, başarı).',
    bilgi: 'Ton: bilgilendirici ve samimi; konuyu sigorta bilinciyle nazikçe ilişkilendir.',
    gecmis: 'Ton: geçmiş olsun dileği; ciddi, saygılı ve sakin; satış dili kullanma.',
  }[tone];
  return [`Gündem konusu: ${t.title}.`, t.newsTitle ? `Haber başlığı: ${t.newsTitle}.` : '', toneText, 'Kulüp arması, logo, gerçek kişi kullanma.']
    .filter(Boolean)
    .join(' ');
}

export type TrendTone = 'kutlama' | 'bilgi' | 'gecmis';

export function defaultTone(kind: TrendKind): TrendTone {
  return kind === 'spor' ? 'kutlama' : kind === 'afet' ? 'gecmis' : 'bilgi';
}
