/**
 * Sigorta Sözlüğü serisinin takvime yerleşimi (React'ten bağımsız, test edilebilir).
 * Seçilen hafta gününde, her hafta ya da iki haftada bir sıradaki terim paylaşılır.
 */

import { addDays, diffDays, weekdayOf, type IsoDate } from './calendar/engine';

export interface GlossaryTerm {
  id: string;
  term: string;
  explanation: string;
  source: string;
  visual: { scene: string; stock: string };
}

export interface GlossaryPrefs {
  enabled: boolean;
  /** 0 = Pazar … 6 = Cumartesi */
  weekday: number;
  everyWeeks: 1 | 2;
  /** Serinin başladığı (ilk paylaşım) tarih; iki haftada bir sayımı buna göre yapılır. */
  anchor: IsoDate | null;
}

export const DEFAULT_GLOSSARY_PREFS: GlossaryPrefs = { enabled: true, weekday: 3, everyWeeks: 1, anchor: null };

export const GLOSSARY_PREFIX = 'sozluk-';

export function parseGlossaryPrefs(json: string | null): GlossaryPrefs {
  try {
    const j = json ? JSON.parse(json) : {};
    return {
      enabled: typeof j.enabled === 'boolean' ? j.enabled : DEFAULT_GLOSSARY_PREFS.enabled,
      weekday: Number.isInteger(j.weekday) && j.weekday >= 0 && j.weekday <= 6 ? j.weekday : DEFAULT_GLOSSARY_PREFS.weekday,
      everyWeeks: j.everyWeeks === 2 ? 2 : 1,
      anchor: typeof j.anchor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.anchor) ? j.anchor : null,
    };
  } catch {
    return { ...DEFAULT_GLOSSARY_PREFS };
  }
}

/** Seçilen hafta gününe denk gelen ilk tarih (bugün dahil). */
export function nextWeekday(from: IsoDate, weekday: number): IsoDate {
  return addDays(from, (weekday - weekdayOf(from) + 7) % 7);
}

/** [from, from+days] aralığındaki sözlük paylaşım tarihleri. */
export function glossarySlots(prefs: GlossaryPrefs, from: IsoDate, days: number): IsoDate[] {
  if (!prefs.enabled) return [];
  const end = addDays(from, days);
  const anchor = prefs.anchor && weekdayOf(prefs.anchor) === prefs.weekday ? prefs.anchor : nextWeekday(from, prefs.weekday);
  const step = 7 * prefs.everyWeeks;
  let d = nextWeekday(from, prefs.weekday);
  // İki haftada birde, çapadan itibaren doğru haftaya hizala.
  const off = ((diffDays(anchor, d) % step) + step) % step;
  if (off !== 0) d = addDays(d, step - off);
  const out: IsoDate[] = [];
  for (; d <= end; d = addDays(d, step)) out.push(d);
  return out;
}

/**
 * Her tarihe bir terim atar. Daha önce atanmış tarihler korunur; yeni tarihlere,
 * hiç atanmamış terimlerden listedeki sıraya göre sıradaki verilir. Terim biterse tarih boş kalır.
 */
export function assignTerms(slots: IsoDate[], assigned: ReadonlyMap<IsoDate, string>, termIds: readonly string[]): Map<IsoDate, string> {
  const used = new Set(assigned.values());
  const out = new Map<IsoDate, string>();
  let cursor = 0;
  for (const date of slots) {
    const existing = assigned.get(date);
    if (existing) {
      out.set(date, existing);
      continue;
    }
    while (cursor < termIds.length && used.has(termIds[cursor])) cursor++;
    if (cursor >= termIds.length) break;
    out.set(date, termIds[cursor]);
    used.add(termIds[cursor]);
  }
  return out;
}

/** Paylaşım metni: açıklama kaynaktaki tanıma dayanır, yapay zekâ yorumu eklenmez. */
export function glossaryPostText(t: GlossaryTerm, agencyName?: string): string {
  const sign = agencyName ? `Poliçenizle ilgili sorularınız için ${agencyName} olarak yanınızdayız.` : 'Poliçenizle ilgili sorularınız için bize ulaşabilirsiniz.';
  return `${t.term} nedir?\n\n${t.explanation}\n\nKaynak: ${t.source}.\n${sign}`;
}
