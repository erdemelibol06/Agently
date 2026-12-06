/** Haftalık özet bildirimi (saf mantık): her pazartesi 09.00'da o haftanın planı. */

export const WEEKLY_KEY = 'weekly_summary';
export const WEEKLY_HOUR = 9;

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Bir sonraki pazartesi 09.00 (bugün pazartesi ve saat 09.00'dan önceyse bugün). */
export function nextMondayAt(now: Date, hour = WEEKLY_HOUR): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  const add = (8 - d.getDay()) % 7; // pazartesi = 1
  d.setDate(d.getDate() + add);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 7);
  return d;
}

/** Pazartesi–pazar arası (yerel tarih). */
export function weekOf(monday: Date): { from: string; to: string } {
  const end = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { from: iso(monday), to: iso(end) };
}

export interface WeeklyCounts {
  /** Hazır'da bu hafta paylaşılacak içerik sayısı. */
  planned: number;
  /** Bu hafta özel günü olup henüz Hazır'a geçmemiş içerik sayısı. */
  pending: number;
  /** Bu haftanın ilk planlı içeriğinin adı. */
  firstName?: string;
}

export function weeklyText(c: WeeklyCounts): { title: string; body: string; url: string } {
  if (c.planned === 0 && c.pending === 0) {
    return { title: 'Bu hafta sakin', body: 'Bu hafta planlı paylaşım yok. Ürünler ya da Sözlük\'ten bir içerik ekleyebilirsiniz.', url: '/takvim' };
  }
  const parts: string[] = [];
  if (c.planned > 0) parts.push(`${c.planned} paylaşım planlı`);
  if (c.pending > 0) parts.push(`${c.pending} içerik onay bekliyor`);
  const first = c.planned > 0 && c.firstName ? ` İlki: ${c.firstName}${/[.?!]$/.test(c.firstName) ? '' : '.'}` : '';
  return {
    title: 'Bu haftanın planı',
    body: `Bu hafta ${parts.join(', ')}.${first}${c.pending > 0 ? ' Dokunun, birlikte hazırlayalım.' : ''}`,
    url: c.pending > 0 ? '/toplu-hazirla' : '/takvim',
  };
}
