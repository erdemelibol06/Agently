/**
 * Sigorta ürünleri içerikleri (React'ten bağımsız, test edilebilir).
 * Bilgiler src/config/sigortaUrunleri.json'dan gelir; her bilgi bir genel şart ya da kanuna dayanır.
 * Metinler yalnızca bu bilgilerle yazılır ve yayından önce kaynağa göre kontrol edilir.
 */

import type { IsoDate, Occurrence } from './calendar/engine';
import { toneInstruction, type TextTone } from './ai/tone';
import { CLICHE_RULE, HOOK_RULE, searchRule } from './ai/prompts';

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
  visual: {
    scene: string;
    stock: string;
    hasarScene?: string;
    /** Ek hikâyeli sahneler (her alternatif farklı bir an). */
    scenes?: SceneItem[];
    /** "Hasar anında ne yapmalı?" konusuna özel sahneler. */
    hasarScenes?: SceneItem[];
    /**
     * Teminat sahneleri: ürünün teminatlarından (genel şart ve bilgiler) birini somut bir hasar anıyla gösterir
     * (ör. kasko: yanma, sel, cam kırılması, yolda kalma). "Neleri kapsar?" konusunda sırayla, diğer konularda
     * ürünün diğer sahneleriyle karışık kullanılır.
     */
    coverages?: CoverageScene[];
  };
  facts: ProductFact[];
}

export interface CoverageScene {
  /** Teminatın Türkçe adı (yalnızca içeride: test, not ve Galeri açıklaması). */
  name: string;
  scene: string;
  stock: string;
  /** Hazır listeye hangi sürümde eklendi (düzenlenmiş ürünlere bir kez aktarılır). */
  v?: number;
}

export interface SceneItem {
  scene: string;
  stock: string;
  /** Hazır listeye hangi sürümde eklendi (düzenlenmiş ürünlere bir kez aktarılır). */
  v?: number;
}

/**
 * Kullanıcının düzenlediği hazır ürüne, hazır listeye sonradan eklenen (`v === version`) sahneleri ekler.
 * Kullanıcının sildiği eski sahneler geri gelmez; zaten olan sahne tekrar eklenmez. Teminat sahnesi aynı
 * adlı teminatın sonuna (yoksa listenin sonuna) eklenir. Değişiklik yoksa aynı nesne döner.
 */
export function withAddedScenes(user: Product, builtin: Product, version: number): Product {
  const uv = user.visual;
  const bv = builtin.visual;
  const known = new Set([uv.scene, uv.hasarScene ?? '', ...(uv.scenes ?? []), ...(uv.hasarScenes ?? []), ...(uv.coverages ?? [])].map((x) => (typeof x === 'string' ? x : x.scene).trim()));
  const fresh = <T extends { scene: string; v?: number }>(list: T[] | undefined) =>
    (list ?? []).filter((x) => x.v === version && !known.has(x.scene.trim())).map(({ v: _v, ...rest }) => rest);
  const scenes = fresh(bv.scenes);
  const hasar = fresh(bv.hasarScenes);
  const covs = fresh(bv.coverages);
  if (!scenes.length && !hasar.length && !covs.length) return user;
  const coverages = [...(uv.coverages ?? [])];
  for (const c of covs) {
    let at = -1;
    coverages.forEach((x, i) => {
      if (x.name === c.name) at = i;
    });
    coverages.splice(at >= 0 ? at + 1 : coverages.length, 0, c);
  }
  return {
    ...user,
    visual: {
      ...uv,
      scenes: [...(uv.scenes ?? []), ...scenes],
      hasarScenes: [...(uv.hasarScenes ?? []), ...hasar],
      coverages,
    },
  };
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

/** Teminat sahnelerinin hepsine eklenen güvenlik notu: kimse yaralı görünmez. */
export const COVERAGE_SAFETY = 'nobody is hurt and everyone is safe, people only seen from behind or at a distance';

const withSafety = (c: CoverageScene) => ({ scene: `${c.scene.replace(/[.\s]+$/, '')}, ${COVERAGE_SAFETY}`, stock: c.stock });

/** Hafta sırası (1970'ten beri): teminatlar haftadan haftaya sırayla döner. */
export function weekIndex(date: IsoDate): number {
  const t = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  return Math.floor(t / (7 * 86_400_000));
}

const rotate = <T,>(list: T[], by: number): T[] => {
  if (list.length === 0) return list;
  const n = ((by % list.length) + list.length) % list.length;
  return [...list.slice(n), ...list.slice(0, n)];
};

/** İki listeyi sırayla karıştırır: a1, b1, a2, b2… */
function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

/** Bir günde kaç alternatif görsel üretildiği (sıra her hafta bu kadar ilerler). */
const PER_WEEK_STEP = 3;

/**
 * Konuya göre sahneler.
 * - "Neleri kapsar?": ürünün teminat sahneleri sırayla (her hafta kaldığı yerden; üç alternatif üç farklı teminat).
 * - "Hasar anında": hasar anları ve teminat sahneleri karışık.
 * - Diğer konular: ürünün ana sahnesi ve teminat sahneleri (genel yaşam sahneleri yalnızca teminat sahnesi
 *   olmayan ürünlerde kullanılır; aksi hâlde görseller teminattan kopuyordu).
 * `date` verilirse liste haftaya göre döndürülür ve sıra korunur (ordered).
 */
export function visualFor(
  p: Product,
  topic: ProductTopic,
  date?: IsoDate,
): { scene: string; stock: string; scenes?: { scene: string; stock: string }[]; ordered?: boolean } {
  const v = p.visual;
  const coverages = (v.coverages ?? []).filter((c) => c.scene.trim()).map(withSafety);
  const general = [{ scene: v.scene, stock: v.stock }, ...(v.scenes ?? [])];
  const hasarOwn = [...(v.hasarScene ? [{ scene: v.hasarScene, stock: v.stock }] : []), ...(v.hasarScenes ?? [])];
  let list: { scene: string; stock: string }[];
  if (topic === 'kapsam' && coverages.length >= 2) list = coverages;
  else if (topic === 'hasar') list = hasarOwn.length > 0 ? interleave(hasarOwn, coverages) : coverages.length >= 3 ? coverages : interleave(coverages, general);
  else list = coverages.length >= 3 ? [general[0], ...coverages] : interleave(general, coverages);
  const ordered = !!date && list.length > 1;
  if (ordered) list = rotate(list, weekIndex(date!) * PER_WEEK_STEP);
  if (list.length <= 1) return list[0];
  return { ...list[0], scenes: list.slice(1), ...(ordered ? { ordered: true } : {}) };
}

export function productOccurrence(cfg: Pick<ProductConfig, 'topics'>, p: Product, topic: ProductTopic, date: IsoDate): Occurrence {
  const title = topicTitle(cfg, p, topic);
  return {
    dayId: productDayId(p.id, topic),
    name: `${p.name} · ${title}`,
    category: 'urun',
    description: factsFor(p, topic).join(' '),
    visual: visualFor(p, topic, date),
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
  'Kaynak, genel şart ya da kanun adı yazma. Emoji kullanma. Hashtag yazma. 3-5 kısa cümle yaz. Sonuna kısa bir iletişim çağrısı ekle.',
  HOOK_RULE,
  CLICHE_RULE,
];

export function buildProductTextRequest(cfg: Pick<ProductConfig, 'topics'>, p: Product, topic: ProductTopic, agencyName?: string, previous?: string, tone?: TextTone, period?: string, place?: string) {
  return {
    system: `Bir sigorta acentesinin sosyal medya hesabı için bilgilendirici paylaşım metni yazıyorsun.\n${RULES.map((r) => `- ${r}`).join('\n')}`,
    user: [
      `Konu: ${topicTitle(cfg, p, topic)} (${p.name})`,
      `Bilgiler (kaynak: ${p.source}):`,
      ...factsFor(p, topic).map((f) => `- ${f}`),
      agencyName ? `Acente adı: ${agencyName}` : '',
      period ? `Dönem: ${period} Bu dönem bilgisini yalnızca giriş için kullan; ürünle ilgili bilgiler yukarıdaki listeden gelmeli, yeni bilgi ekleme.` : '',
      toneInstruction(tone),
      searchRule(place),
      tone === 'kisa' ? 'En fazla üç kısa cümle yaz; yalnızca en önemli bilgiyi ver.' : '',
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

/** Paylaşım metninde kaynak satırı olmaz (yapay zekâ yine de yazarsa çıkarılır). */
export function stripSource(body: string): string {
  return body.replace(/^\s*Kaynak:.*$/gim, '').replace(/\n{3,}/g, '\n\n').trim();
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
  let re: RegExp;
  try {
    re = new RegExp(p.match, 'i');
  } catch {
    // Bozuk eşleme ifadesi (ör. elle düzenlenmiş kayıt) taramayı çökertmesin: düz metin olarak aranır.
    re = new RegExp(p.match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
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

/* ---------- Ürün yönetimi (ekleme, düzenleme, gizleme) ---------- */

export type ProductOrigin = 'builtin' | 'edited' | 'custom';

export interface ProductEntry {
  product: Product;
  origin: ProductOrigin;
  /** Paylaşım dışı (seriye girmez, listede "Kapalı" bölümünde). */
  hidden: boolean;
}

/** Hazır ürünler + kullanıcının düzenledikleri (aynı kimlik) ve eklediği ürünler. */
export function mergeProducts(builtin: Product[], user: Product[], hidden: ReadonlySet<string>): ProductEntry[] {
  const byId = new Map(user.map((p) => [p.id, p] as const));
  const out: ProductEntry[] = builtin.map((b) => {
    const u = byId.get(b.id);
    return { product: u ?? b, origin: u ? 'edited' : 'builtin', hidden: hidden.has(b.id) };
  });
  const builtinIds = new Set(builtin.map((b) => b.id));
  for (const u of user) if (!builtinIds.has(u.id)) out.push({ product: u, origin: 'custom', hidden: hidden.has(u.id) });
  return out;
}

const fold = (s: string) =>
  s
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');

/** Yeni ürün kimliği: "ozel-dis-hekimi-sorumluluk-lq3x". Nokta içermez (gün kimliğinde ayraç). */
export function newProductId(name: string, now = Date.now()): string {
  const slug = fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'urun';
  return `ozel-${slug}-${now.toString(36).slice(-4)}`;
}

/** Mevzuat eşleşmesi için ürün adından kelime: "Diş hekimi sorumluluk sigortası" → "diş hekimi sorumluluk". */
export function matchFor(short: string): string {
  const words = short
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && w !== 'sigortası' && w !== 'sigorta');
  return words.join(' ') || 'sigorta';
}

/** Kaydetmeden önce eksikler (boşsa geçerli). */
export function productProblems(p: Product): string[] {
  const out: string[] = [];
  if (!p.name.trim()) out.push('Ürün adını yazın.');
  if (!p.short.trim()) out.push('Kısa adı yazın (başlıklarda kullanılır).');
  if (!p.facts.some((f) => f.topic === 'nedir' && f.text.trim())) out.push('"Nedir?" konusuna en az bir bilgi yazın.');
  if (!p.visual.scene.trim()) out.push('Görselde ne olacağını yazın.');
  (p.visual.coverages ?? []).forEach((c, i) => {
    if (c.name.trim() && !c.scene.trim()) out.push(`"${c.name.trim()}" teminatının görsel sahnesini yazın.`);
    else if (!c.name.trim() && c.scene.trim()) out.push(`${i + 1}. teminat sahnesinin teminat adını yazın.`);
  });
  return out;
}

/** Boş bilgileri atar, metinleri kırpar. */
/** Stok arama kelimeleri yazılmadıysa sahnenin ilk dört kelimesi. */
const stockFrom = (scene: string) => scene.trim().split(/\s+/).slice(0, 4).join(' ');

export function cleanProduct(p: Product): Product {
  return {
    ...p,
    name: p.name.trim(),
    short: p.short.trim(),
    tagline: p.tagline.trim(),
    source: p.source.trim() || 'Poliçe genel ve özel şartları',
    match: p.match.trim() || matchFor(p.short),
    tags: p.tags.map((t) => t.replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean),
    visual: {
      ...p.visual,
      scene: p.visual.scene.trim(),
      stock: p.visual.stock.trim() || stockFrom(p.visual.scene),
      coverages: (p.visual.coverages ?? [])
        .map((c) => ({ name: c.name.trim(), scene: c.scene.trim(), stock: c.stock.trim() || stockFrom(c.scene) }))
        .filter((c) => c.name && c.scene),
    },
    facts: p.facts.map((f) => ({ ...f, text: f.text.trim() })).filter((f) => f.text),
  };
}
