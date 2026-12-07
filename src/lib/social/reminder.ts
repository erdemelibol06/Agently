/** Paylaşım saati bildirimi (saf mantık): hangi platformlarda tek dokunuşla yayın yapılacağına göre metin ve bağlantı. */

export type OneTap = 'ig' | 'li';

const NAMES: Record<OneTap, string> = { ig: 'Instagram', li: 'LinkedIn' };
const LOCATIVE: Record<OneTap, string> = { ig: "Instagram'da", li: "LinkedIn'de" };

/** "Instagram'da", "LinkedIn'de", "Instagram ve LinkedIn'de" (ek yalnızca sondakine). */
export function whereText(list: OneTap[]): string {
  if (list.length === 0) return '';
  return [...list.slice(0, -1).map((k) => NAMES[k]), LOCATIVE[list[list.length - 1]]].join(' ve ');
}

export function parseOneTap(raw: string | string[] | undefined): OneTap[] {
  const v = Array.isArray(raw) ? raw.join(',') : (raw ?? '');
  return (['ig', 'li'] as const).filter((k) => v.split(',').includes(k));
}

export function reminderContent(p: { id: number; name: string; oneTap: OneTap[]; facebookAuto?: boolean }): { title: string; body: string; url: string } {
  const fb = p.facebookAuto ? " Facebook'ta kendiliğinden yayınlanıyor." : '';
  if (p.oneTap.length === 0) {
    return { title: 'Paylaşım zamanı', body: `${p.name} içeriği hazır. Dokunun, görsel ve metin açılsın.${fb}`, url: `/hazir/${p.id}` };
  }
  const where = whereText(p.oneTap);
  return {
    title: `${where} yayınla`,
    body: `${p.name} hazır. Dokunun, ${where} yayınlansın.${fb}`,
    url: `/hazir/${p.id}?publish=${p.oneTap.join(',')}`,
  };
}
