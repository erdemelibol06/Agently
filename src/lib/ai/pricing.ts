import type { ProviderPricing } from './types';

const DOLLAR = '$';

/** "$0,041" — Türkçe ondalık virgülüyle; 0,1'in altındaki küsuratlı tutarlar 3 basamak. */
export function formatUsd(n: number): string {
  const digits = n < 0.1 && Math.round(n * 1000) % 10 !== 0 ? 3 : 2;
  return DOLLAR + n.toFixed(digits).replace('.', ',');
}

/** Görsel başına fiyat metni: "$0,041" ya da aralık varsa "$0,04–0,08 (genelde $0,06)". */
export function perImageText(p: ProviderPricing): string {
  if (p.min !== undefined && p.max !== undefined) {
    return `${formatUsd(p.min)}–${formatUsd(p.max).slice(1)} (genelde ${formatUsd(p.perImage)})`;
  }
  if (p.min !== undefined && p.min < p.perImage) return `${formatUsd(p.min)}–${formatUsd(p.perImage).slice(1)}`;
  return formatUsd(p.perImage);
}

/** Belirli sayıda görselin tahmini maliyeti (sürpriz olmasın diye üst değer kullanılır). */
export function costOf(p: ProviderPricing, images: number): number {
  return Math.round(images * (p.max ?? p.perImage) * 1000) / 1000;
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** "2026-12" → "Aralık 2026" */
export function checkedText(p: ProviderPricing): string {
  const [y, m] = p.checkedAt.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : p.checkedAt;
}
