/** Sosyal medya hesapları (saf mantık): platformlar, hesap adresi biçimi, bağlantı süresi. */

export type PlatformId = 'instagram' | 'facebook' | 'x' | 'tiktok' | 'linkedin';

export const PLATFORMS: { id: PlatformId; label: string; placeholder: string; hint: string }[] = [
  { id: 'instagram', label: 'Instagram', placeholder: '@kullaniciadi', hint: 'Instagram kullanıcı adınız' },
  { id: 'facebook', label: 'Facebook', placeholder: 'facebook.com/sayfaniz', hint: 'Facebook Sayfanızın adresi' },
  { id: 'x', label: 'X', placeholder: '@kullaniciadi', hint: 'X kullanıcı adınız' },
  { id: 'tiktok', label: 'TikTok', placeholder: '@kullaniciadi', hint: 'TikTok kullanıcı adınız' },
  { id: 'linkedin', label: 'LinkedIn', placeholder: 'linkedin.com/company/...', hint: 'LinkedIn profil ya da şirket sayfası adresi' },
];

export function isPlatformId(v: unknown): v is PlatformId {
  return typeof v === 'string' && PLATFORMS.some((p) => p.id === v);
}

export function platformLabel(id: string): string {
  return PLATFORMS.find((p) => p.id === id)?.label ?? id;
}

/** Kullanıcı adı alanları: baştaki @ ve adres kısmı atılır, tek @ eklenir. Adres alanları olduğu gibi kalır. */
export function normalizeHandle(id: PlatformId, raw: string): string {
  const v = raw.trim();
  if (!v) return '';
  if (id === 'facebook' || id === 'linkedin') return v.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const m = v.match(/(?:instagram\.com|x\.com|twitter\.com|tiktok\.com)\/@?([A-Za-z0-9._]+)/i);
  const name = (m ? m[1] : v).replace(/^@+/, '').replace(/\/+$/, '');
  return name ? `@${name}` : '';
}

/** LinkedIn anahtarı oluşturulduğu günden 60 gün geçerlidir. */
export const LINKEDIN_TOKEN_DAYS = 60;

/** Kalan gün (bugün dahil değil); negatif değer süresinin dolduğunu gösterir. */
export function daysLeft(connectedAt: string, validDays: number, now: Date): number {
  const start = new Date(connectedAt).getTime();
  if (Number.isNaN(start)) return 0;
  return Math.floor((start + validDays * 86400_000 - now.getTime()) / 86400_000);
}

export function expiryText(left: number): string {
  if (left < 0) return 'Anahtarın süresi doldu; yeni anahtar alıp yeniden bağlayın.';
  if (left === 0) return 'Anahtarın süresi bugün doluyor.';
  return `Anahtarın süresi ${left} gün sonra doluyor.`;
}
