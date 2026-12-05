/**
 * Şablonlar: logo, telefon, web adresi ve başlığın görsel üzerindeki yeri.
 * React'ten bağımsız; ölçüler 1080 px genişliğe göre yazılır, çizimde ölçeklenir.
 */

export type TemplateId = 'gradyan' | 'cam' | 'dinamik' | 'editoryal' | 'bant' | 'kart' | 'cerceve' | 'kose';

/** Logonun arkasındaki zemin: yok (yalnızca logo), açık ya da koyu küçük zemin. */
export type LogoPlate = 'none' | 'light' | 'dark';

export interface TemplateDef {
  id: TemplateId;
  name: string;
  description: string;
  /** "Modern" ya da "Klasik" grubu. */
  group: 'modern' | 'klasik';
}

export const TEMPLATES: TemplateDef[] = [
  { id: 'gradyan', name: 'Gradyan', description: 'Tam ekran görsel, kurumsal renkte derin geçiş, büyük başlık', group: 'modern' },
  { id: 'cam', name: 'Cam panel', description: 'Buzlu cam görünümlü panelde başlık ve iletişim', group: 'modern' },
  { id: 'dinamik', name: 'Dinamik', description: 'Eğik renk bloğu ve vurgu şeridiyle hareketli düzen', group: 'modern' },
  { id: 'editoryal', name: 'Editoryal', description: 'Dergi düzeni: açık zemin, çerçeveli görsel, zarif başlık', group: 'modern' },
  { id: 'bant', name: 'Alt bant', description: 'Başlık üstte, logo ve iletişim altta renkli bantta', group: 'klasik' },
  { id: 'kart', name: 'Alt kart', description: 'Altta beyaz kart içinde başlık ve iletişim', group: 'klasik' },
  { id: 'cerceve', name: 'Çerçeve', description: 'Kurumsal renkte çerçeve, bilgiler çerçevede', group: 'klasik' },
  { id: 'kose', name: 'Sade', description: 'Köşede küçük logo, altta başlık ve telefon', group: 'klasik' },
];

export interface TemplatePrefs {
  defaultId: TemplateId;
  /** Hikâye (9:16) çıktısında ortadaki gönderinin şablonu. */
  storyId: TemplateId;
  showLogo: boolean;
  showPhone: boolean;
  showWebsite: boolean;
  showHeadline: boolean;
  /** Başlığın üstünde tarih etiketi (ör. "5 ARALIK"). */
  showDate: boolean;
  logoPlate: LogoPlate;
}

export const DEFAULT_TEMPLATE_PREFS: TemplatePrefs = {
  defaultId: 'gradyan',
  storyId: 'cam',
  showLogo: true,
  showPhone: true,
  showWebsite: true,
  showHeadline: true,
  showDate: true,
  logoPlate: 'none',
};

export function isTemplateId(v: unknown): v is TemplateId {
  return typeof v === 'string' && TEMPLATES.some((t) => t.id === v);
}

export const TEMPLATE_PREFS_VERSION = 2;

export function parseTemplatePrefs(json: string | null): TemplatePrefs {
  try {
    const j = json ? JSON.parse(json) : {};
    // Sürüm 2'den önce kaydedilen tercihlerde (yalnızca klasik şablonlar varken) modern varsayılanlara geçilir.
    const legacy = j.v !== TEMPLATE_PREFS_VERSION;
    return {
      defaultId: !legacy && isTemplateId(j.defaultId) ? j.defaultId : DEFAULT_TEMPLATE_PREFS.defaultId,
      storyId: !legacy && isTemplateId(j.storyId) ? j.storyId : DEFAULT_TEMPLATE_PREFS.storyId,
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
}

const MONTHS = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];

/** "2026-12-05" → "5 ARALIK" */
export function dateEyebrow(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ''}`.trim();
}

/** Tarihe bağlı olmayan içerikler (sigorta ürünleri, sözlük): görselde tarih etiketi olmaz. */
export const UNDATED_CATEGORIES = ['urun', 'sozluk'];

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
