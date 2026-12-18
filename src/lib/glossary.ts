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

/** Seri ayarı değişti mi? (Başlangıç tarihi hariç: o, kayıt sırasında hesaplanır.) */
export function samePrefs(a: GlossaryPrefs, b: GlossaryPrefs): boolean {
  return a.enabled === b.enabled && a.weekday === b.weekday && a.everyWeeks === b.everyWeeks;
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
    // Terim bitti: bu tarih boş kalır, ama sonraki tarihlerdeki mevcut atamalar korunmaya devam eder.
    if (cursor >= termIds.length) continue;
    out.set(date, termIds[cursor]);
    used.add(termIds[cursor]);
  }
  return out;
}

/**
 * Terimi öne almak için tarih: terim yakın bir tarihte zaten varsa o tarih, yoksa içeriği (görsel ya da onaylı
 * paylaşım) olmayan en yakın seri tarihi. `replaced`: o tarihte yer açılan terim (seride sonraki tarihe kayar).
 */
export function forwardSlot(
  dates: readonly IsoDate[],
  assigned: ReadonlyMap<IsoDate, string>,
  termId: string,
  busy: ReadonlySet<IsoDate>,
): { date: IsoDate; replaced: string | null } | null {
  const own = dates.find((d) => assigned.get(d) === termId);
  if (own) return { date: own, replaced: null };
  const free = dates.find((d) => !busy.has(d));
  return free ? { date: free, replaced: assigned.get(free) ?? null } : null;
}

/**
 * Terimi `slots`ın ilk tarihine yerleştirir; sonraki terimler sırasını koruyarak birer tarih kayar.
 * Terim listede zaten varsa kayma onun eski yerinde biter; yoksa son terim tarihsiz kalır (seri sonunda yeniden atanır).
 * `slots`: içeriği olmayan gelecekteki seri tarihleri, tarih sırasıyla.
 */
export function shiftTerms(slots: readonly { date: IsoDate; termId: string }[], termId: string): Map<IsoDate, string> {
  const rest = slots.map((s) => s.termId).filter((id) => id !== termId);
  const order = [termId, ...rest];
  return new Map(slots.map((s, i) => [s.date, order[i]]));
}

/** Paylaşım metni: açıklama kaynaktaki tanıma dayanır, yapay zekâ yorumu eklenmez. */
export function glossaryPostText(t: GlossaryTerm, agencyName?: string): string {
  const sign = agencyName ? `Poliçenizle ilgili sorularınız için ${agencyName} olarak yanınızdayız.` : 'Poliçenizle ilgili sorularınız için bize ulaşabilirsiniz.';
  return `${t.term} nedir?\n\n${t.explanation}\n\n${sign}`;
}

/* ---------- Terim yönetimi (ekleme, düzenleme, çıkarma) ---------- */

export interface TermEntry {
  term: GlossaryTerm;
  origin: 'builtin' | 'edited' | 'custom';
  /** Seriden çıkarıldı (listede "Çıkarılan terimler" bölümünde). */
  hidden: boolean;
}

/** Hazır terimler + düzenlenenler (aynı kimlik) + eklenenler; eklenenler serinin sonuna girer. */
export function mergeTerms(builtin: GlossaryTerm[], user: GlossaryTerm[], hidden: ReadonlySet<string>): TermEntry[] {
  const byId = new Map(user.map((t) => [t.id, t] as const));
  const out: TermEntry[] = builtin.map((b) => ({ term: byId.get(b.id) ?? b, origin: byId.has(b.id) ? 'edited' : 'builtin', hidden: hidden.has(b.id) }));
  const ids = new Set(builtin.map((b) => b.id));
  for (const u of user) if (!ids.has(u.id)) out.push({ term: u, origin: 'custom', hidden: hidden.has(u.id) });
  return out;
}

/** Görsel sahnesi yazılmayan terimler için genel ve şık bir sahne. */
export const DEFAULT_TERM_VISUAL = {
  scene: 'an elegant desk with an insurance policy document, a fountain pen and a magnifying glass, a small house model and car keys beside it, soft window light',
  stock: 'insurance policy document desk',
};

export function newTermId(term: string, now = Date.now()): string {
  const slug = term
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `ozel-${slug || 'terim'}-${now.toString(36).slice(-4)}`;
}

/** Kaydetmeden önce eksikler. */
export function termProblems(t: GlossaryTerm): string[] {
  const out: string[] = [];
  if (!t.term.trim()) out.push('Terimi yazın.');
  if (t.explanation.trim().length < 20) out.push('Açıklamayı yazın (en az bir cümle).');
  return out;
}

export function cleanTerm(t: GlossaryTerm): GlossaryTerm {
  const scene = t.visual.scene.trim();
  return {
    ...t,
    term: t.term.trim(),
    explanation: t.explanation.trim(),
    source: t.source.trim() || 'Poliçe genel şartları',
    visual: scene ? { scene, stock: t.visual.stock.trim() || scene.split(/\s+/).slice(0, 4).join(' ') } : { ...DEFAULT_TERM_VISUAL },
  };
}
