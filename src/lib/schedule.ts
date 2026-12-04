/** Paylaşım zamanı hesapları (yerel saat; "YYYY-MM-DDTHH:MM"). */

export const DEFAULT_POST_HOUR = 10;

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalStamp(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
  if (!m) return new Date(NaN);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

/**
 * Varsayılan paylaşım zamanı: özel günün ilk günü saat 10.00.
 * O saat geçtiyse (gün başlamış ya da bugün) en yakın 5 dakikaya yuvarlanmış "şimdi + 15 dk".
 */
export function defaultScheduleFor(occStart: string, now: Date = new Date(), hour = DEFAULT_POST_HOUR): string {
  const [y, mo, d] = occStart.split('-').map(Number);
  const planned = new Date(y, mo - 1, d, hour, 0);
  if (planned.getTime() > now.getTime() + 10 * 60_000) return toLocalStamp(planned);
  const soon = new Date(now.getTime() + 15 * 60_000);
  soon.setMinutes(Math.ceil(soon.getMinutes() / 5) * 5, 0, 0);
  return toLocalStamp(soon);
}
