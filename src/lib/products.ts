/**
 * Sigorta ürünleri içerikleri (React'ten bağımsız, test edilebilir).
 * Bilgiler src/config/sigortaUrunleri.json'dan gelir; her bilgi bir genel şart ya da kanuna dayanır.
 * Metinler yalnızca bu bilgilerle yazılır ve yayından önce kaynağa göre kontrol edilir.
 */

import type { IsoDate, Occurrence } from './calendar/engine';

export type ProductTopic = 'nedir' | 'kapsam' | 'kimler' | 'hasar' | 'ipucu';
export const TOPIC_ORDER: ProductTopic[] = ['nedir', 'kapsam', 'kimler', 'hasar', 'ipucu'];

export interface ProductFact {
  topic: ProductTopic;
  text: string;
}

export interface Product {
  id: string;
  name: string;
  /** Başlıklarda kullanılan kısa ad ("Kasko", "Trafik sigortası"). */
  short: string;
  group: string;
  mandatory: boolean;
  /** Bilgilerin dayandığı genel şart / kanun. */
  source: string;
  /** Kaynak güncellemesinde (TSB, SEDDK) bu ürünü ilgilendiren başlıkları bulan kelimeler. */
  match: string;
  tagline: string;
  tags: string[];
  visual: { scene: string; stock: string; hasarScene?: string };
  facts: ProductFact[];
}

export interface ProductConfig {
  checkedAt: IsoDate;
  groups: Record<string, string>;
  topics: Record<ProductTopic, string>;
  products: Product[];
}

export const PRODUCT_PREFIX = 'urun-';

export function productDayId(productId: string, topic: ProductTopic): string {
  return `${PRODUCT_PREFIX}${productId}.${topic}`;
}

export function parseProductDayId(dayId: string): { productId: string; topic: ProductTopic } | null {
  if (!dayId.startsWith(PRODUCT_PREFIX)) return null;
  const rest = dayId.slice(PRODUCT_PREFIX.length);
  const dot = rest.lastIndexOf('.');
  if (dot <= 0) return null;
  const topic = rest.slice(dot + 1) as ProductTopic;
  return TOPIC_ORDER.includes(topic) ? { productId: rest.slice(0, dot), topic } : null;
}

/** Ürünün içerik hazırlanabilecek konuları (bilgisi olanlar). Genel tanım her konuda bağlam olarak kullanılır. */
export function topicsOf(p: Product): ProductTopic[] {
  return TOPIC_ORDER.filter((t) => p.facts.some((f) => f.topic === t));
}

export function topicTitle(cfg: Pick<ProductConfig, 'topics'>, p: Product, topic: ProductTopic): string {
  return cfg.topics[topic].replace('{short}', p.short);
}

/** Bu konunun metninde kullanılacak bilgiler: konunun kendi bilgileri + ürünün tanımı. */
export function factsFor(p: Product, topic: ProductTopic): string[] {
  const own = p.facts.filter((f) => f.topic === topic).map((f) => f.text);
  const intro = topic === 'nedir' ? [] : p.facts.filter((f) => f.topic === 'nedir').map((f) => f.text).slice(0, 1);
  return [...intro, ...own];
}

export function productOccurrence(cfg: Pick<ProductConfig, 'topics'>, p: Product, topic: ProductTopic, date: IsoDate): Occurrence {
  const title = topicTitle(cfg, p, topic);
  return {
    dayId: productDayId(p.id, topic),
    name: `${p.name} · ${title}`,
    category: 'urun',
    description: factsFor(p, topic).join(' '),
    visual: { scene: topic === 'hasar' && p.visual.hasarScene ? p.visual.hasarScene : p.visual.scene, stock: p.visual.stock },
    greeting: p.tagline,
    headline: title,
    tags: [...p.tags, 'Sigorta'],
    start: date,
    end: date,
    estimated: false,
  };
}

/* ---------- Haftalık seri ---------- */

/** Seri sırası: önce tüm ürünlerin "nedir"i, sonra "kapsam"ı… (aynı ürün art arda gelmez). */
export function seriesOrder(products: Product[]): string[] {
  const out: string[] = [];
  for (const topic of TOPIC_ORDER) for (const p of products) if (topicsOf(p).includes(topic)) out.push(productDayId(p.id, topic));
  return out;
}

/* ---------- Metin ---------- */

const RULES = [
  'Türkçe yaz; sade, samimi ve kurumsal bir dil kullan.',
  'YALNIZCA aşağıdaki "Bilgiler" listesindeki bilgileri kullan. Listede olmayan rakam, oran, süre, tutar, limit, teminat ya da şart EKLEME.',
  '"en ucuz", "en uygun", "kesin ödeme", "garanti", "%100", "bedava", "risksiz", "her şeyi karşılar", "tüm hasarlar" gibi ifadeleri ASLA kullanma.',
  'Kesin vaatte bulunma; ayrıntıların poliçe şartlarına göre değiştiğini hatırlat.',
  'Emoji kullanma. Hashtag yazma. 3-5 kısa cümle yaz. Sonuna kısa bir iletişim çağrısı ekle.',
];

export function buildProductTextRequest(cfg: Pick<ProductConfig, 'topics'>, p: Product, topic: ProductTopic, agencyName?: string, previous?: string) {
  return {
    system: `Bir sigorta acentesinin sosyal medya hesabı için bilgilendirici paylaşım metni yazıyorsun.\n${RULES.map((r) => `- ${r}`).join('\n')}`,
    user: [
      `Konu: ${topicTitle(cfg, p, topic)} (${p.name})`,
      `Bilgiler (kaynak: ${p.source}):`,
      ...factsFor(p, topic).map((f) => `- ${f}`),
      agencyName ? `Acente adı: ${agencyName}` : '',
      previous ? `Önceki metinden farklı yaz:\n${previous}` : '',
      'Yalnızca paylaşım metnini yaz.',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 400,
  };
}

/** Yapay zekâ kullanılamazsa: bilgiler doğrudan, kaynağıyla birlikte. */
export function fallbackProductText(cfg: Pick<ProductConfig, 'topics'>, p: Product, topic: ProductTopic, agencyName?: string): string {
  const sign = agencyName ? `Poliçenizle ilgili sorularınız için ${agencyName} olarak yanınızdayız.` : 'Poliçenizle ilgili sorularınız için bize ulaşabilirsiniz.';
  return `${topicTitle(cfg, p, topic)}\n\n${factsFor(p, topic).join(' ')}\n\nAyrıntılar poliçe şartlarına göre değişebilir.\n${sign}`;
}

export function sourceLine(p: Product): string {
  return `Kaynak: ${p.source}.`;
}

/** Metnin sonuna kaynak satırını ekler (yoksa). */
export function withSource(body: string, p: Product): string {
  return body.includes('Kaynak:') ? body : `${body.trim()}\n\n${sourceLine(p)}`;
}

/* ---------- Kaynak kontrolü ---------- */

const ABSOLUTE = /(her şeyi|her türlü|tüm hasar|bütün hasar|tamamını karşıla|sınırsız|hiçbir (risk|endişe|masraf)|kesinlikle|mutlaka öde|anında öde|koşulsuz)/i;

export interface CheckIssue {
  kind: 'number' | 'absolute';
  text: string;
}

/**
 * Metni ürün bilgileriyle karşılaştırır: kaynakta olmayan rakamlar (limit, oran, süre) ve
 * kesin vaat içeren ifadeler bildirilir. Yasaklı ifadeler ayrıca findBannedPhrases ile kontrol edilir.
 */
export function checkProductText(body: string, p: Product): CheckIssue[] {
  const facts = p.facts.map((f) => f.text).join(' ') + ` ${p.source} ${p.name}`;
  const issues: CheckIssue[] = [];
  const text = body.replace(/Kaynak:.*$/m, '');
  for (const m of text.matchAll(/\d[\d.,]*\s*(%|gün|ay|yıl|saat|TL|lira|bin|milyon)?/gi)) {
    const num = m[0].trim();
    const digits = num.match(/\d[\d.,]*/)![0].replace(/[.,]$/, '');
    if (!facts.includes(digits) && !issues.some((i) => i.text === num)) issues.push({ kind: 'number', text: num });
  }
  const abs = ABSOLUTE.exec(text);
  if (abs) issues.push({ kind: 'absolute', text: abs[0] });
  return issues;
}

export function issueLabel(i: CheckIssue): string {
  return i.kind === 'number' ? `Kaynakta olmayan rakam: "${i.text}"` : `Kesin vaat içeren ifade: "${i.text}"`;
}

/* ---------- Mevzuat güncellemesi ---------- */

export interface SourceItemLike {
  url: string;
  title: string;
  firstSeen: string;
}

/**
 * Kaynak güncellemesinde (TSB genel şartlar, SEDDK mevzuat/duyurular) bu ürünü ilgilendiren yeni başlıklar.
 * İlk taramada bulunanlar (baseline) ve kullanıcının "kontrol ettim" dediği tarihten öncekiler sayılmaz.
 */
export function productAlerts(p: Product, items: SourceItemLike[], since: string | null): SourceItemLike[] {
  if (items.length === 0) return [];
  const baseline = items.reduce((min, i) => (i.firstSeen < min ? i.firstSeen : min), items[0].firstSeen);
  const after = since && since > baseline ? since : baseline;
  const re = new RegExp(p.match, 'i');
  const lower = (s: string) => s.replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');
  const decode = (u: string) => {
    try {
      return decodeURIComponent(u);
    } catch {
      return u;
    }
  };
  return items.filter((i) => i.firstSeen > after && (re.test(i.title) || re.test(lower(i.title)) || re.test(decode(i.url))));
}
