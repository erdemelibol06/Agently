/**
 * Önemli gün tarih motoru.
 *
 * Tüm tarihler saat dilimi sorunu yaşanmaması için takvim günü olarak
 * ("YYYY-MM-DD") işlenir; hesaplar UTC üzerinden yapılır.
 * Bu dosya React ya da Expo'ya bağlı değildir; testlerle doğrudan sınanır.
 */

export type IsoDate = string; // "YYYY-MM-DD"

export interface MonthDay {
  month: number; // 1-12
  day: number;
}

export type DayRule =
  | { type: 'fixed'; month: number; day: number }
  | { type: 'range'; start: MonthDay; end: MonthDay }
  /** Ayın n. haftanın günü (weekday: 0 = Pazar … 6 = Cumartesi). n = -1 son. */
  | { type: 'nthWeekday'; month: number; weekday: number; n: number }
  /** Ayın n. haftanın gününde başlayan, lengthDays sürecek dönem. */
  | { type: 'weekStartingNthWeekday'; month: number; weekday: number; n: number; lengthDays: number }
  /** Her yıl değişen günler için tablo; tabloda olmayan yıllar için isteğe bağlı tahmini kural. */
  | { type: 'table'; dates: TableEntry[]; fallback?: DayRule };

export interface TableEntry {
  start: IsoDate;
  end?: IsoDate;
  estimated?: boolean;
}

export interface DayDefinition {
  id: string;
  name: string;
  category: string;
  description?: string;
  tone?: 'solemn';
  /** Görsel için elle yazılmış İngilizce sahne ve stok arama kelimeleri. */
  visual?: DayVisual;
  /** Görselde başlığın altındaki kısa tebrik/anma cümlesi. */
  greeting?: string;
  /** Güne özel hashtagler ("#" olmadan). */
  tags?: string[];
  /** Şehre özel gün: acentenin adresinde bu şehir yoksa varsayılan olarak kapalı. */
  city?: string;
  rule: DayRule;
}

export interface DayVisual {
  scene: string;
  stock: string;
  /** Gerçek fotoğraf öncelikli gün: stok sitelerinde sırayla aranacak kelimeler (yapay zekâ yalnızca sembolik sahne çizer). */
  photo?: string[];
  /** Önce bu albümdeki fotoğraflar kullanılır (ör. 'ataturk' → adında "Atatürk" geçen albüm). */
  album?: string;
  /** Bu günde istemden silinmeyecek yer adları (ör. ankara). */
  places?: string[];
  /** Ek sahneler: her alternatif farklı bir hikâye anlatır (ör. trafik: kaza tespiti, yolda kalan sürücü, çekici). */
  scenes?: { scene: string; stock: string }[];
  /** Sahneler verilen sırayla kullanılır (rastgele başlangıç yok): teminatlar haftadan haftaya sırayla döner. */
  ordered?: boolean;
}

export interface Occurrence {
  dayId: string;
  name: string;
  category: string;
  description?: string;
  tone?: 'solemn';
  visual?: DayVisual;
  greeting?: string;
  tags?: string[];
  /** Görsel başlığı gün adından farklıysa (ör. "Muafiyet nedir?"). */
  headline?: string;
  /** Dönemsel kampanya içeriği ise kampanya bilgisi (metin bu döneme bağlanır). */
  campaign?: { id: string; title: string; context: string };
  start: IsoDate;
  end: IsoDate;
  /** Tarih resmî kaynakla doğrulanmadı, tahmini. */
  estimated: boolean;
}

/* ---------- Tarih yardımcıları ---------- */

const MS_PER_DAY = 86_400_000;

export function toIso(year: number, month: number, day: number): IsoDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIso(iso: IsoDate): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Geçersiz tarih: ${iso}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) throw new Error(`Geçersiz tarih: ${iso}`);
  return { year, month, day };
}

function toEpochDay(iso: IsoDate): number {
  const { year, month, day } = parseIso(iso);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

function fromEpochDay(epochDay: number): IsoDate {
  const d = new Date(epochDay * MS_PER_DAY);
  return toIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  return fromEpochDay(toEpochDay(iso) + days);
}

/** b - a, gün olarak. */
export function diffDays(a: IsoDate, b: IsoDate): number {
  return toEpochDay(b) - toEpochDay(a);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 0 = Pazar … 6 = Cumartesi */
export function weekdayOf(iso: IsoDate): number {
  const { year, month, day } = parseIso(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Cihazın yerel saatine göre bugünün tarihi. */
export function todayIso(now: Date = new Date()): IsoDate {
  return toIso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function nthWeekdayOfMonth(year: number, month: number, weekday: number, n: number): IsoDate | null {
  if (n === -1) {
    const last = daysInMonth(year, month);
    const lastWd = weekdayOf(toIso(year, month, last));
    return toIso(year, month, last - ((lastWd - weekday + 7) % 7));
  }
  const firstWd = weekdayOf(toIso(year, month, 1));
  const day = 1 + ((weekday - firstWd + 7) % 7) + (n - 1) * 7;
  return day <= daysInMonth(year, month) ? toIso(year, month, day) : null;
}

/** 29 Şubat gibi o yıl olmayan günler için ayın son gününe kaydırır. */
function safeDate(year: number, month: number, day: number): IsoDate {
  return toIso(year, month, Math.min(day, daysInMonth(year, month)));
}

/* ---------- Kural → yıl içindeki tarih(ler) ---------- */

interface Span {
  start: IsoDate;
  end: IsoDate;
  estimated: boolean;
}

/** Bir kuralın, başlangıcı verilen yıla düşen tarihlerini döndürür. */
export function spansForYear(rule: DayRule, year: number): Span[] {
  switch (rule.type) {
    case 'fixed': {
      const d = safeDate(year, rule.month, rule.day);
      return [{ start: d, end: d, estimated: false }];
    }
    case 'range': {
      const start = safeDate(year, rule.start.month, rule.start.day);
      // Bitiş ayı başlangıçtan önceyse dönem yılı aşar (ör. 28 Aralık – 3 Ocak).
      const endYear = rule.end.month < rule.start.month ? year + 1 : year;
      return [{ start, end: safeDate(endYear, rule.end.month, rule.end.day), estimated: false }];
    }
    case 'nthWeekday': {
      const d = nthWeekdayOfMonth(year, rule.month, rule.weekday, rule.n);
      return d ? [{ start: d, end: d, estimated: false }] : [];
    }
    case 'weekStartingNthWeekday': {
      const d = nthWeekdayOfMonth(year, rule.month, rule.weekday, rule.n);
      return d ? [{ start: d, end: addDays(d, Math.max(1, rule.lengthDays) - 1), estimated: false }] : [];
    }
    case 'table': {
      const rows = rule.dates.filter((r) => parseIso(r.start).year === year);
      if (rows.length > 0) {
        return rows.map((r) => ({ start: r.start, end: r.end ?? r.start, estimated: !!r.estimated }));
      }
      if (rule.fallback) {
        return spansForYear(rule.fallback, year).map((s) => ({ ...s, estimated: true }));
      }
      return [];
    }
  }
}

/* ---------- Yaklaşan günler ---------- */

export interface UpcomingOptions {
  /** Bugün (dahil). */
  from: IsoDate;
  /** Kaç gün ileriye bakılacağı (bugün + days dahil). */
  days: number;
  /** Kapatılan gün kimlikleri. */
  disabled?: ReadonlySet<string>;
}

/**
 * Pencereye (from … from+days) değen tüm günleri, başlangıç tarihine göre
 * sıralı döndürür. Devam eden haftalar (başlamış ama bitmemiş) de dahildir.
 */
export function upcomingOccurrences(defs: readonly DayDefinition[], opts: UpcomingOptions): Occurrence[] {
  const windowEnd = addDays(opts.from, opts.days);
  const startYear = parseIso(opts.from).year;
  const endYear = parseIso(windowEnd).year;
  const out: Occurrence[] = [];

  for (const def of defs) {
    if (opts.disabled?.has(def.id)) continue;
    // Önceki yıldan taşan dönemler için bir yıl geriden başlanır.
    for (let y = startYear - 1; y <= endYear; y++) {
      for (const span of spansForYear(def.rule, y)) {
        if (span.end < opts.from || span.start > windowEnd) continue;
        out.push({
          dayId: def.id,
          name: def.name,
          category: def.category,
          description: def.description,
          tone: def.tone,
          visual: def.visual,
          greeting: def.greeting,
          tags: def.tags,
          start: span.start,
          end: span.end,
          estimated: span.estimated,
        });
      }
    }
  }

  return out.sort((a, b) => (a.start === b.start ? a.name.localeCompare(b.name, 'tr') : a.start < b.start ? -1 : 1));
}

/* ---------- Türkçe tarih biçimleri ---------- */

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

export function monthShort(iso: IsoDate): string {
  return MONTHS_SHORT[parseIso(iso).month - 1];
}

export function formatLong(iso: IsoDate, withWeekday = true): string {
  const { year, month, day } = parseIso(iso);
  const base = `${day} ${MONTHS[month - 1]} ${year}`;
  return withWeekday ? `${base} ${WEEKDAYS[weekdayOf(iso)]}` : base;
}

export function formatRange(start: IsoDate, end: IsoDate): string {
  if (start === end) return formatLong(start, false);
  const s = parseIso(start);
  const e = parseIso(end);
  if (s.year === e.year && s.month === e.month) return `${s.day}–${e.day} ${MONTHS[s.month - 1]} ${s.year}`;
  if (s.year === e.year) return `${s.day} ${MONTHS[s.month - 1]} – ${e.day} ${MONTHS[e.month - 1]} ${s.year}`;
  return `${formatLong(start, false)} – ${formatLong(end, false)}`;
}

/** "Bugün", "Yarın", "3 gün sonra", "Devam ediyor" */
export function relativeLabel(occ: Pick<Occurrence, 'start' | 'end'>, today: IsoDate): string {
  if (occ.start <= today && occ.end >= today && occ.start !== occ.end) return 'Devam ediyor';
  const d = diffDays(today, occ.start);
  if (d === 0) return 'Bugün';
  if (d === 1) return 'Yarın';
  return `${d} gün sonra`;
}
