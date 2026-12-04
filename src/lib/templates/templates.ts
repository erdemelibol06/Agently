/**
 * Şablonlar: logo, telefon, web adresi ve başlığın görsel üzerindeki yeri.
 * React'ten bağımsız; ölçüler 1080 px genişliğe göre yazılır, çizimde ölçeklenir.
 */

export type TemplateId = 'bant' | 'kart' | 'cerceve' | 'kose';

export interface TemplateDef {
  id: TemplateId;
  name: string;
  description: string;
}

export const TEMPLATES: TemplateDef[] = [
  { id: 'bant', name: 'Alt bant', description: 'Başlık üstte, logo ve iletişim altta renkli bantta' },
  { id: 'kart', name: 'Alt kart', description: 'Altta beyaz kart içinde başlık ve iletişim' },
  { id: 'cerceve', name: 'Çerçeve', description: 'Kurumsal renkte çerçeve, bilgiler çerçevede' },
  { id: 'kose', name: 'Sade', description: 'Köşede küçük logo, altta başlık ve telefon' },
];

export interface TemplatePrefs {
  defaultId: TemplateId;
  /** Hikâye (9:16) çıktısında ortadaki gönderinin şablonu. */
  storyId: TemplateId;
  showLogo: boolean;
  showPhone: boolean;
  showWebsite: boolean;
  showHeadline: boolean;
}

export const DEFAULT_TEMPLATE_PREFS: TemplatePrefs = {
  defaultId: 'bant',
  storyId: 'kart',
  showLogo: true,
  showPhone: true,
  showWebsite: true,
  showHeadline: true,
};

export function isTemplateId(v: unknown): v is TemplateId {
  return typeof v === 'string' && TEMPLATES.some((t) => t.id === v);
}

export function parseTemplatePrefs(json: string | null): TemplatePrefs {
  try {
    const j = json ? JSON.parse(json) : {};
    return {
      defaultId: isTemplateId(j.defaultId) ? j.defaultId : DEFAULT_TEMPLATE_PREFS.defaultId,
      storyId: isTemplateId(j.storyId) ? j.storyId : DEFAULT_TEMPLATE_PREFS.storyId,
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
}

/** Görsel başlığı: gün adı + tebrik/anma cümlesi. */
export function defaultHeadline(day: { name: string; greeting?: string; tone?: 'solemn'; headline?: string }): Headline {
  return { title: day.headline ?? day.name, subtitle: day.greeting ?? (day.tone === 'solemn' ? 'Saygıyla anıyoruz' : '') };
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
