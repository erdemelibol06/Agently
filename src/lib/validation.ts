/** Basit form doğrulamaları. Hata metni döner, geçerliyse null. */

export function required(value: string, label: string): string | null {
  return value.trim().length === 0 ? `${label} zorunludur.` : null;
}

/** Türkiye telefon numarası: 10 hane (5xx / 3xx) veya başında 0 / +90. */
export function phone(value: string, opts: { optional?: boolean } = {}): string | null {
  const v = value.trim();
  if (!v) return opts.optional ? null : 'Telefon zorunludur.';
  let digits = v.replace(/[^\d]/g, '');
  if (digits.startsWith('90') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  const ok = digits.length === 10 || (digits.length === 7 && digits.startsWith('444'));
  if (!ok) return 'Geçerli bir telefon numarası girin.';
  return null;
}

export function website(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  return /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(v) ? null : 'Geçerli bir web adresi girin.';
}

export function hexColor(value: string): string | null {
  return /^#[0-9a-f]{6}$/i.test(value.trim()) ? null : 'Renk #RRGGBB biçiminde olmalı.';
}

export function normalizeHex(value: string): string {
  let v = value.trim().toUpperCase();
  if (!v.startsWith('#')) v = `#${v}`;
  return v;
}

/** "@kullanici", tam adres ya da kullanıcı adını sade hale getirir. */
export function normalizeHandle(value: string): string {
  return value.trim();
}
