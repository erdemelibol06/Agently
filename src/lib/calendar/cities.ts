/** Şehre özel günler (kurtuluş günleri vb.): acentenin adresinde o şehir geçiyorsa varsayılan olarak açık. */

const fold = (s: string) =>
  s
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c] ?? c);

/** Adreslerden biri şehri içeriyor mu? (büyük/küçük harf ve Türkçe karakter duyarsız, tam kelime) */
export function addressesMention(city: string, addresses: string[]): boolean {
  const c = fold(city);
  return addresses.some((a) => new RegExp(`(^|[^a-z])${c}([^a-z]|$)`).test(fold(a)));
}

/**
 * Etkin kapalı gün kümesi: kullanıcının açıkça kapattıkları + tercih yapılmamış şehir günlerinden
 * acentenin şehrine ait olmayanlar.
 */
export function effectiveDisabled(
  defs: { id: string; city?: string }[],
  prefs: Map<string, boolean>,
  addresses: string[],
): Set<string> {
  const out = new Set<string>();
  for (const [id, enabled] of prefs) if (!enabled) out.add(id);
  for (const d of defs) {
    if (!d.city || prefs.has(d.id)) continue;
    if (!addressesMention(d.city, addresses)) out.add(d.id);
  }
  return out;
}
