/**
 * Şablonlar: logo, telefon, web adresi ve başlığın görsel üzerindeki yeri.
 * React'ten bağımsız; ölçüler 1080 px genişliğe göre yazılır, çizimde ölçeklenir.
 */

/** Kullanıcının eklediği şablon (PNG çerçeve ya da bant): "ozel-<kimlik>". */
export type CustomTemplateId = `ozel-${string}`;

export type TemplateId =
  | CustomTemplateId
  // Gönderi: özel günler ve gündem
  | 'gradyan'
  | 'cam'
  | 'dinamik'
  | 'editoryal'
  | 'bant'
  | 'kart'
  | 'cerceve'
  | 'kose'
  | 'bolunmus'
  | 'polaroid'
  | 'daire'
  | 'manset'
  | 'gece'
  | 'kemer'
  | 'filtre'
  | 'tebrik'
  | 'vurgu'
  | 'prestij'
  | 'serit'
  // Bilgi kartı: sigorta ürünleri ve sözlük
  | 'soru'
  | 'liste'
  | 'ikon'
  | 'karusel'
  | 'biliyor'
  | 'sozlukkart';

/** Logonun arkasındaki zemin: yok (yalnızca logo), açık ya da koyu küçük zemin. */
export type LogoPlate = 'none' | 'light' | 'dark';

export interface TemplateDef {
  id: TemplateId;
  name: string;
  description: string;
  /** "Gönderi" (özel günler) ya da "Bilgi kartı" (ürün ve sözlük) grubu. */
  group: 'gonderi' | 'bilgi';
}

/** Hazır şablonlar (25). Ayarlarda her biri açılıp kapatılabilir; Havuz'da yalnızca açık olanlar listelenir. */
export const TEMPLATES: TemplateDef[] = [
  { id: 'gradyan', name: 'Gradyan', description: 'Tam ekran görsel, kurumsal renkte derin geçiş ve büyük başlık', group: 'gonderi' },
  { id: 'cam', name: 'Cam panel', description: 'Görselin bulanık hâlinden buzlu cam panelde başlık ve iletişim', group: 'gonderi' },
  { id: 'dinamik', name: 'Dinamik', description: 'Eğik renk bloğu ve vurgu şeridiyle hareketli düzen', group: 'gonderi' },
  { id: 'editoryal', name: 'Editoryal', description: 'Dergi düzeni: açık zemin, çerçeveli görsel, zarif başlık', group: 'gonderi' },
  { id: 'bant', name: 'Alt bant', description: 'Başlık üstte, logo ve iletişim altta renkli bantta', group: 'gonderi' },
  { id: 'kart', name: 'Alt kart', description: 'Altta beyaz kart içinde başlık ve iletişim', group: 'gonderi' },
  { id: 'cerceve', name: 'Çerçeve', description: 'Kurumsal renkte çerçeve, bilgiler çerçevede', group: 'gonderi' },
  { id: 'kose', name: 'Sade', description: 'Köşede küçük logo, altta başlık ve telefon', group: 'gonderi' },
  { id: 'bolunmus', name: 'Bölünmüş', description: 'Üstte görsel, altta kurumsal renk zeminde büyük başlık', group: 'gonderi' },
  { id: 'polaroid', name: 'Polaroid', description: 'Krem zeminde hafif eğik, beyaz kenarlı fotoğraf', group: 'gonderi' },
  { id: 'daire', name: 'Daire', description: 'Kurumsal renk zeminde yuvarlak görsel, ortalı başlık', group: 'gonderi' },
  { id: 'manset', name: 'Manşet', description: 'Gazete manşeti: acente adı başlıkta, çizgiler ve tarih', group: 'gonderi' },
  { id: 'gece', name: 'Gece', description: 'Koyu zemin, parlayan vurgu rengiyle başlık', group: 'gonderi' },
  { id: 'kemer', name: 'Kemer', description: 'Açık zeminde kemer biçimli görsel, zarif yazı', group: 'gonderi' },
  { id: 'filtre', name: 'Renk filtresi', description: 'Görsel kurumsal renge boyanır, ortada büyük başlık', group: 'gonderi' },
  { id: 'tebrik', name: 'Tebrik kartı', description: 'Ortada başlık, üstte logo, altta iletişim; kutlamalar için', group: 'gonderi' },
  { id: 'vurgu', name: 'Vurgulu başlık', description: 'Başlık satırları renkli etiket zeminde', group: 'gonderi' },
  { id: 'prestij', name: 'Prestij', description: 'Koyu zemin, ince çift çerçeve ve serif başlık', group: 'gonderi' },
  { id: 'serit', name: 'Yan şerit', description: 'Solda dikey renkli şerit, başlık sağ altta', group: 'gonderi' },
  { id: 'soru', name: 'Soru-cevap', description: 'Büyük soru ve kısa cevap; ürün ve sözlük içerikleri için', group: 'bilgi' },
  { id: 'liste', name: 'Kontrol listesi', description: '3 maddelik numaralı liste (ör. hasar anında yapılacaklar)', group: 'bilgi' },
  { id: 'ikon', name: 'İkonlu kart', description: 'Büyük ikon, başlık ve tek cümlelik bilgi', group: 'bilgi' },
  { id: 'karusel', name: 'Karusel', description: 'Kaydırmalı çoklu gönderi: kapak, her madde ayrı sayfa, iletişim sayfası', group: 'bilgi' },
  { id: 'biliyor', name: 'Biliyor muydunuz?', description: 'Büyük etiket ve kısa bilgi notu', group: 'bilgi' },
  { id: 'sozlukkart', name: 'Sözlük kartı', description: 'Sözlük maddesi düzeni: terim, tür ve tanım', group: 'bilgi' },
];

/* ---------- Kullanıcının eklediği şablonlar ---------- */

/** Eklenen görselin yeri: tüm görselin üzerinde çerçeve, altta ya da üstte bant. */
export type CustomPlacement = 'tam' | 'alt' | 'ust';

export interface CustomTemplate {
  id: CustomTemplateId;
  name: string;
  /** Medya klasöründeki PNG dosyası. */
  fileName: string;
  /** PNG'nin en/boy oranı (genişlik / yükseklik). */
  aspect: number;
  placement: CustomPlacement;
  /** Başlık (gün adı) görselin üzerine yazılsın mı? */
  showHeadline: boolean;
  group: TemplateDef['group'];
  /** Bant: gönderi genişliğine oranı (0.2-1; yoksa tam genişlik). */
  size?: number;
  /** Bant: yatay yeri (yoksa ortada). */
  align?: 'sol' | 'orta' | 'sag';
  /** Bant: kenardan boşluklu, köşeleri yuvarlak. */
  inset?: boolean;
  /** Şablonun ilk (toparlanmamış) dosyası; yeniden toparlamak için. */
  source?: string;
  /** Toparlama sürümü. */
  v?: number;
}

export const PLACEMENT_LABELS: Record<CustomPlacement, string> = { tam: 'Tam çerçeve', alt: 'Alt bant', ust: 'Üst bant' };

let customTemplates: CustomTemplate[] = [];

/** Kayıtlı kullanıcı şablonlarını tanıtır (açılışta ve her değişiklikte). */
export function setCustomTemplates(list: CustomTemplate[]): void {
  customTemplates = list;
}

export function listCustomTemplates(): CustomTemplate[] {
  return customTemplates;
}

export function isCustomTemplateId(v: unknown): v is CustomTemplateId {
  return typeof v === 'string' && v.startsWith('ozel-');
}

export function findCustomTemplate(id: string): CustomTemplate | undefined {
  return customTemplates.find((c) => c.id === id);
}

function customDef(c: CustomTemplate): TemplateDef {
  const parts = [PLACEMENT_LABELS[c.placement], c.showHeadline ? 'başlıklı' : 'başlıksız'];
  return { id: c.id, name: c.name, description: `Sizin şablonunuz · ${parts.join(', ')}`, group: c.group };
}

/** Kullanıcı şablonları (önce) + hazır şablonlar. */
export function allTemplates(): TemplateDef[] {
  return [...customTemplates.map(customDef), ...TEMPLATES];
}

/** Şablonun görünen adı; kaldırılan ya da silinen şablonlar için açıklayıcı ad. */
export function templateName(id: string): string {
  const t = allTemplates().find((x) => x.id === id);
  if (t) return t.name;
  if (id === 'genel') return 'Genel (kaldırıldı)';
  if (isCustomTemplateId(id)) return 'Silinen şablon';
  return id;
}

/** Kayıtlı listeyi okur; bozuk kayıtlar atlanır. */
export function parseCustomTemplates(json: string | null): CustomTemplate[] {
  try {
    const j = JSON.parse(json ?? '[]') as unknown;
    if (!Array.isArray(j)) return [];
    return j
      .filter((x): x is CustomTemplate => !!x && typeof x === 'object' && isCustomTemplateId((x as CustomTemplate).id) && typeof (x as CustomTemplate).fileName === 'string')
      .map((x) => ({
        id: x.id,
        name: typeof x.name === 'string' && x.name.trim() ? x.name.trim() : 'Şablonum',
        fileName: x.fileName,
        aspect: typeof x.aspect === 'number' && x.aspect > 0 ? x.aspect : 0.8,
        placement: x.placement === 'alt' || x.placement === 'ust' ? x.placement : 'tam',
        showHeadline: x.showHeadline !== false,
        group: x.group === 'bilgi' ? 'bilgi' : 'gonderi',
        ...(typeof x.size === 'number' && x.size > 0 ? { size: Math.min(1, Math.max(0.2, x.size)) } : null),
        ...(x.align === 'sol' || x.align === 'orta' || x.align === 'sag' ? { align: x.align } : null),
        ...(x.inset === true ? { inset: true } : null),
        ...(typeof x.source === 'string' ? { source: x.source } : null),
        ...(typeof x.v === 'number' ? { v: x.v } : null),
      }));
  } catch {
    return [];
  }
}

export const TEMPLATE_GROUPS: { id: TemplateDef['group']; label: string; hint: string }[] = [
  { id: 'gonderi', label: 'Gönderi', hint: 'Özel günler ve gündem' },
  { id: 'bilgi', label: 'Bilgi kartı', hint: 'Sigorta ürünleri ve sözlük' },
];

/** Hikâyede kullanılamayan (çok sayfalı) şablonlar. */
export const MULTI_PAGE_TEMPLATES: TemplateId[] = ['karusel'];

export interface TemplatePrefs {
  /** Özel günler ve gündem için varsayılan şablon. */
  defaultId: TemplateId;
  /** Sigorta ürünleri ve sözlük içerikleri için varsayılan şablon. */
  infoId: TemplateId;
  /** Hikâye (9:16) çıktısında ortadaki gönderinin şablonu. */
  storyId: TemplateId;
  /** Kapatılan şablonlar (Havuz'da ve otomatik seçimde kullanılmaz). Yeni eklenen şablonlar açık gelir. */
  disabled: TemplateId[];
  /** Açıksa her içerik açık şablonlar arasından sırayla farklı bir şablonla hazırlanır. */
  variety: boolean;
  showLogo: boolean;
  showPhone: boolean;
  showWebsite: boolean;
  showHeadline: boolean;
  /** Başlığın üstünde tarih etiketi (ör. "5 ARALIK"). */
  showDate: boolean;
  logoPlate: LogoPlate;
  /** Paylaşım performansına göre şablon seçim ağırlıkları (kaydedilmez; performans verisinden hesaplanır). */
  weights?: Record<string, number>;
}

export const DEFAULT_TEMPLATE_PREFS: TemplatePrefs = {
  defaultId: 'gradyan',
  infoId: 'soru',
  storyId: 'gradyan',
  disabled: [],
  variety: false,
  showLogo: true,
  showPhone: true,
  showWebsite: true,
  showHeadline: true,
  showDate: true,
  logoPlate: 'none',
};

export function isTemplateId(v: unknown): v is TemplateId {
  return typeof v === 'string' && allTemplates().some((t) => t.id === v);
}

/** Geçerli şablon kimliği; tanınmıyorsa null. */
export function normalizeTemplateId(v: unknown): TemplateId | null {
  return isTemplateId(v) ? v : null;
}

/** Tarihe bağlı olmayan içerikler (sigorta ürünleri, sözlük): bilgi kartı şablonu ve tarih etiketsiz görsel. */
export const UNDATED_CATEGORIES = ['urun', 'sozluk'];

export const groupOf = (id: TemplateId): TemplateDef['group'] => allTemplates().find((t) => t.id === id)?.group ?? 'gonderi';

export const isEnabled = (prefs: TemplatePrefs, id: TemplateId) => !prefs.disabled.includes(id);

/** Ayarı açık şablonlar (isteğe bağlı olarak tek grupta). */
export function enabledTemplates(prefs: TemplatePrefs, group?: TemplateDef['group']): TemplateDef[] {
  return allTemplates().filter((t) => isEnabled(prefs, t.id) && (!group || t.group === group));
}

/** Basit, kararlı karma (aynı içerik her seferinde aynı şablonu alsın). */
function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/**
 * İçerik türüne göre varsayılan şablon: ürün ve sözlükte bilgi kartı, diğerlerinde gönderi şablonu.
 * Seçili varsayılan kapatıldıysa grubun ilk açık şablonu kullanılır. "Çeşitlendir" açıksa ve `seed`
 * verildiyse açık şablonlar arasından içeriğe göre sabit bir şablon seçilir (karusel hariç).
 */
export function defaultTemplateFor(prefs: TemplatePrefs, category?: string, seed?: string): TemplateId {
  const group = UNDATED_CATEGORIES.includes(category ?? '') ? 'bilgi' : 'gonderi';
  const chosen = group === 'bilgi' ? prefs.infoId : prefs.defaultId;
  const pool = enabledTemplates(prefs, group);
  if (prefs.variety && seed) {
    const rot = pool.filter((t) => !MULTI_PAGE_TEMPLATES.includes(t.id));
    if (rot.length > 0) {
      const w = prefs.weights;
      if (w && Object.keys(w).length > 0) {
        // Başarılı şablonlar daha sık: ağırlıklı ama yine tohuma bağlı (aynı gün hep aynı şablon).
        const ws = rot.map((t) => w[t.id] ?? 1);
        const total = ws.reduce((a, b) => a + b, 0);
        let r = ((hashOf(seed) % 10_000) / 10_000) * total;
        for (let i = 0; i < rot.length; i++) {
          r -= ws[i];
          if (r < 0) return rot[i].id;
        }
        return rot[rot.length - 1].id;
      }
      return rot[hashOf(seed) % rot.length].id;
    }
  }
  if (isEnabled(prefs, chosen) || pool.length === 0) return chosen;
  return pool[0].id;
}

/** Görselde kullanılacak şablon: görsele özel seçim varsa o, yoksa içerik türünün varsayılanı. */
export function effectiveTemplate(itemTemplate: string | null | undefined, prefs: TemplatePrefs, category?: string, seed?: string): TemplateId {
  return normalizeTemplateId(itemTemplate) ?? defaultTemplateFor(prefs, category, seed);
}

export const TEMPLATE_PREFS_VERSION = 6;

export function parseTemplatePrefs(json: string | null): TemplatePrefs {
  try {
    const j = json ? JSON.parse(json) : {};
    // Sürüm 2'den önce kaydedilen tercihlerde (yalnızca klasik şablonlar varken) modern varsayılanlara geçilir.
    const legacy = ![2, 3, 4, 5, TEMPLATE_PREFS_VERSION].includes(j.v);
    const pick = (v: unknown, fallback: TemplateId) => (legacy ? fallback : (normalizeTemplateId(v) ?? fallback));
    // Kaldırılan "Genel" şablonu ve silinen kullanıcı şablonları tanınmaz; yerine varsayılan gelir.
    // Kullanıcı şablonları bu çağrıdan önce `setCustomTemplates` ile tanıtılmış olmalı.
    const disabled = Array.isArray(j.disabled) ? ([...new Set(j.disabled.filter(isTemplateId))] as TemplateId[]) : [];
    return {
      defaultId: pick(j.defaultId, DEFAULT_TEMPLATE_PREFS.defaultId),
      infoId: normalizeTemplateId(j.infoId) ?? DEFAULT_TEMPLATE_PREFS.infoId,
      storyId: pick(j.storyId, DEFAULT_TEMPLATE_PREFS.storyId),
      disabled,
      variety: j.variety === true,
      showDate: typeof j.showDate === 'boolean' ? j.showDate : true,
      logoPlate: j.logoPlate === 'light' || j.logoPlate === 'dark' ? j.logoPlate : 'none',
      showLogo: typeof j.showLogo === 'boolean' ? j.showLogo : true,
      showPhone: typeof j.showPhone === 'boolean' ? j.showPhone : true,
      showWebsite: typeof j.showWebsite === 'boolean' ? j.showWebsite : true,
      showHeadline: typeof j.showHeadline === 'boolean' ? j.showHeadline : true,
    };
  } catch {
    return { ...DEFAULT_TEMPLATE_PREFS };
  }
}

export interface Headline {
  title: string;
  subtitle: string;
  /** Başlığın üstündeki küçük etiket (tarih). */
  eyebrow?: string;
  /** Bilgi kartları için soru, kısa cevap ve maddeler. */
  card?: CardExtras;
  /** İkonlu kartta çizilecek ikon. */
  icon?: CardIcon;
  /** Karusel iç sayfası (kapakta yok). */
  slide?: { kind: 'point' | 'end'; index: number; total: number; text?: string };
}

export interface CardExtras {
  question: string;
  answer: string;
  points: string[];
}

export type CardIcon =
  | 'car' | 'home' | 'store' | 'heart' | 'shield' | 'briefcase' | 'plane' | 'leaf' | 'book' | 'star'
  | 'users' | 'clock' | 'handshake' | 'calendar' | 'umbrella' | 'paw' | 'boat' | 'truck' | 'piggy' | 'phone' | 'check';

/**
 * Telefonu okunaklı yazar: "03122701111" → "0312 270 11 11", "+90 532 123 45 67" → "0532 123 45 67",
 * "4441234" → "444 12 34". Tanınmayan biçim olduğu gibi bırakılır.
 */
export function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  let n = d;
  if (n.length === 12 && n.startsWith('90')) n = `0${n.slice(2)}`;
  if (n.length === 10 && !n.startsWith('0') && !n.startsWith('444')) n = `0${n}`;
  if (n.length === 11 && n.startsWith('0')) return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7, 9)} ${n.slice(9)}`;
  if (n.length === 7 && n.startsWith('444')) return `444 ${n.slice(3, 5)} ${n.slice(5)}`;
  return raw.trim();
}

const MONTHS = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];

/** "2026-12-05" → "5 ARALIK" */
export function dateEyebrow(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ''}`.trim();
}

/** Görsel başlığı: gün adı + tebrik/anma cümlesi (+ tarih etiketi). */
export function defaultHeadline(day: { name: string; greeting?: string; tone?: 'solemn'; headline?: string; start?: string; category?: string }): Headline {
  const h: Headline = { title: day.headline ?? day.name, subtitle: day.greeting ?? (day.tone === 'solemn' ? 'Saygıyla anıyoruz' : '') };
  if (day.start && !UNDATED_CATEGORIES.includes(day.category ?? '')) h.eyebrow = dateEyebrow(day.start);
  return h;
}

/** "#2B59C3" rengini siyaha doğru koyulaştırır (0–1). Geçişlerde derinlik için. */
export function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#0B1220';
  const n = parseInt(m[1], 16);
  const f = (c: number) => Math.round(c * (1 - amount)).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

/** Rengi saydamlıkla yazar: ("#2B59C3", 0.5) → "rgba(43,89,195,0.5)". */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(11,18,32,${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Görselde gösterilecek web adresi: "https://www." kısmı atılır. */
export function displayWebsite(url: string): string {
  return url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}

/** Arka plan rengine göre okunaklı yazı rengi (beyaz ya da koyu lacivert). */
export function readableOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#FFFFFF';
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Beyaz ve koyu lacivert (#13233F, göreli parlaklık ≈ 0.017) arasından kontrastı yüksek olanı seç.
  const onWhite = 1.05 / (lum + 0.05);
  const onInk = (lum + 0.05) / (0.017 + 0.05);
  return onInk > onWhite ? '#13233F' : '#FFFFFF';
}

/** Başlık uzunluğuna göre yazı boyutu (1080 px genişlikte). */
export function titleSize(title: string): number {
  const n = title.length;
  if (n <= 14) return 92;
  if (n <= 24) return 78;
  if (n <= 36) return 64;
  return 54;
}

/**
 * Başlığı satırlara böler (vurgulu başlık şablonunda her satır ayrı renkli zeminde durur).
 * Kelimeler bölünmez; satır en fazla `max` karakter olur (tek kelime daha uzunsa kendi satırında kalır).
 */
export function lineChunks(text: string, max = 16): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= max) cur = `${cur} ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Sözlük kartında terim: "Muafiyet nedir?" → "Muafiyet". */
export function termOf(title: string): string {
  return title.replace(/\s+(nedir|ne demek|ne demektir)\s*\??\s*$/i, '').replace(/\?$/, '').trim() || title;
}
