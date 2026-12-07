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
/** "HH:MM" biçimini doğrular; geçersizse null. */
export function parseTime(value: string | null | undefined): { h: number; m: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? { h, m: min } : null;
}

export function formatTime(h: number, m: number): string {
  return `${pad(h)}:${pad(m)}`;
}

/**
 * Havuz'da seçilen saatle paylaşım zamanı. Saat seçilmediyse varsayılan (10.00).
 * Seçilen an geçmişse ya da 10 dakikadan yakınsa varsayılan kuraldaki "şimdi + 15 dk" kullanılır.
 */
export function scheduleWithTime(occStart: string, time: string | null | undefined, now: Date = new Date()): string {
  const t = parseTime(time);
  if (!t) return defaultScheduleFor(occStart, now);
  const [y, mo, d] = occStart.split('-').map(Number);
  const planned = new Date(y, mo - 1, d, t.h, t.m);
  if (planned.getTime() > now.getTime() + 10 * 60_000) return toLocalStamp(planned);
  return defaultScheduleFor(occStart, now);
}

/** Paylaşım günü özel günden farklıysa açıklama: "Özel günden 2 gün önce paylaşılır." */
export function shareDateNote(occStart: string, occEnd: string, shareDate: string | null | undefined): string | null {
  if (!shareDate || (shareDate >= occStart && shareDate <= occEnd)) return null;
  const day = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 86_400_000;
  };
  const diff = shareDate < occStart ? day(occStart) - day(shareDate) : day(shareDate) - day(occEnd);
  return `Takvimdeki günden ${diff} gün ${shareDate < occStart ? 'önce' : 'sonra'} paylaşılır.`;
}

export function defaultScheduleFor(occStart: string, now: Date = new Date(), hour = DEFAULT_POST_HOUR): string {
  const [y, mo, d] = occStart.split('-').map(Number);
  const planned = new Date(y, mo - 1, d, hour, 0);
  if (planned.getTime() > now.getTime() + 10 * 60_000) return toLocalStamp(planned);
  const soon = new Date(now.getTime() + 15 * 60_000);
  soon.setMinutes(Math.ceil(soon.getMinutes() / 5) * 5, 0, 0);
  return toLocalStamp(soon);
}
