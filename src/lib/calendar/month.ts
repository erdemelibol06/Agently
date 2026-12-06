/**
 * Aylık takvim görünümü (saf mantık): ay ızgarası ve günlere düşen işaretler.
 * Hafta pazartesi başlar.
 */

export const WEEKDAY_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Ayın haftaları; ay dışındaki hücreler null. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = pazar
  const offset = (first + 6) % 7;
  const total = daysInMonth(year, month);
  const cells: (string | null)[] = [...Array(offset).fill(null)];
  for (let d = 1; d <= total; d++) cells.push(isoOf(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

export interface MonthPost {
  id: number;
  name: string;
  /** "YYYY-MM-DDTHH:MM" yerel saat. */
  scheduledAt: string;
  status: 'ready' | 'shared';
}

export interface MonthDay {
  dayId: string;
  name: string;
  start: string;
  end: string;
}

export interface DayMarks {
  /** O güne denk gelen özel günler (henüz Hazır'a geçmemiş olanlar). */
  days: MonthDay[];
  planned: MonthPost[];
  shared: MonthPost[];
}

export const EMPTY_MARKS: DayMarks = { days: [], planned: [], shared: [] };

/**
 * Günlere işaretler: Hazır'daki paylaşımlar planlandıkları güne, özel günler başlangıç gününe düşer.
 * Paylaşımı olan özel gün ayrıca gösterilmez.
 */
export function monthMarks(days: MonthDay[], posts: MonthPost[], postKeys: Set<string>): Map<string, DayMarks> {
  const out = new Map<string, DayMarks>();
  const get = (iso: string) => {
    let m = out.get(iso);
    if (!m) {
      m = { days: [], planned: [], shared: [] };
      out.set(iso, m);
    }
    return m;
  };
  for (const p of posts) {
    const iso = p.scheduledAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
    (p.status === 'shared' ? get(iso).shared : get(iso).planned).push(p);
  }
  for (const d of days) {
    if (postKeys.has(`${d.dayId}@${d.start}`)) continue;
    get(d.start).days.push(d);
  }
  return out;
}

/** Aynı güne iki ya da daha fazla paylaşım planlandıysa uyarı (takipçiler aynı gün iki gönderi görür). */
export function crowdedDays(marks: Map<string, DayMarks>): string[] {
  return [...marks.entries()].filter(([, m]) => m.planned.length + m.shared.length >= 2).map(([iso]) => iso).sort();
}

/** Bugünden itibaren, ay içinde hiçbir şey olmayan gün sayısı (boş günler). */
export function emptyDays(year: number, month: number, marks: Map<string, DayMarks>, today: string): number {
  let n = 0;
  for (let d = 1; d <= daysInMonth(year, month); d++) {
    const iso = isoOf(year, month, d);
    if (iso < today) continue;
    const m = marks.get(iso);
    if (!m || m.days.length + m.planned.length + m.shared.length === 0) n++;
  }
  return n;
}
