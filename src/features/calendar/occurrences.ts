import type { SQLiteDatabase } from 'expo-sqlite';
import glossaryConfig from '@/config/sigortaSozlugu.json';
import { getCustomDays } from '@/db/calendarRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { addDays, todayIso, upcomingOccurrences, type IsoDate, type Occurrence } from '@/lib/calendar/engine';
import {
  assignTerms,
  GLOSSARY_PREFIX,
  glossarySlots,
  nextWeekday,
  parseGlossaryPrefs,
  type GlossaryPrefs,
  type GlossaryTerm,
} from '@/lib/glossary';
import { allDefinitions, loadDisabled } from './definitions';
import { isProductDay, loadProducts, productDayOccurrence, productOccurrences } from '@/features/products/productService';

export const GLOSSARY: GlossaryTerm[] = glossaryConfig.terms as GlossaryTerm[];
const PREFS_KEY = 'glossary_prefs';

export function findTerm(id: string): GlossaryTerm | undefined {
  return GLOSSARY.find((t) => t.id === id);
}

export function isGlossaryDay(dayId: string): boolean {
  return dayId.startsWith(GLOSSARY_PREFIX);
}

export function glossaryOccurrence(term: GlossaryTerm, date: IsoDate): Occurrence {
  return {
    dayId: `${GLOSSARY_PREFIX}${term.id}`,
    name: `Sigorta Sözlüğü · ${term.term}`,
    category: 'sozluk',
    description: term.explanation,
    visual: term.visual,
    greeting: 'Sigorta Sözlüğü',
    headline: `${term.term} nedir?`,
    tags: ['SigortaSözlüğü', term.term],
    start: date,
    end: date,
    estimated: false,
  };
}

export async function loadGlossaryPrefs(db: SQLiteDatabase): Promise<GlossaryPrefs> {
  return parseGlossaryPrefs(await getSetting(db, PREFS_KEY));
}

/** Ayar değişince gelecekteki (henüz onaylanmamış, görseli olmayan) atamalar silinir; seri yeni günlere kayar. */
export async function saveGlossaryPrefs(db: SQLiteDatabase, prefs: GlossaryPrefs): Promise<void> {
  const today = todayIso();
  const next = { ...prefs, anchor: prefs.enabled ? nextWeekday(today, prefs.weekday) : prefs.anchor };
  await setSetting(db, PREFS_KEY, JSON.stringify(next));
  await db.runAsync(
    `DELETE FROM glossary_slots WHERE date >= ?
     AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.day_id = 'sozluk-' || glossary_slots.term_id AND p.occ_start = glossary_slots.date)
     AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = 'sozluk-' || glossary_slots.term_id AND i.occ_start = glossary_slots.date)`,
    today,
  );
}

export async function getGlossaryAssignments(db: SQLiteDatabase): Promise<Map<IsoDate, string>> {
  const rows = await db.getAllAsync<{ date: string; term_id: string }>('SELECT date, term_id FROM glossary_slots');
  return new Map(rows.map((r) => [r.date, r.term_id]));
}

async function glossaryOccurrences(db: SQLiteDatabase, from: IsoDate, days: number): Promise<Occurrence[]> {
  let prefs = await loadGlossaryPrefs(db);
  if (!prefs.enabled) return [];
  if (!prefs.anchor) {
    prefs = { ...prefs, anchor: nextWeekday(todayIso(), prefs.weekday) };
    await setSetting(db, PREFS_KEY, JSON.stringify(prefs));
  }
  const slots = glossarySlots(prefs, from, days);
  const assigned = await getGlossaryAssignments(db);
  const result = assignTerms(slots, assigned, GLOSSARY.map((t) => t.id));
  const out: Occurrence[] = [];
  for (const [date, termId] of result) {
    const term = findTerm(termId);
    if (!term) continue;
    if (!assigned.has(date)) await db.runAsync('INSERT OR IGNORE INTO glossary_slots (date, term_id) VALUES (?, ?)', date, termId);
    out.push(glossaryOccurrence(term, date));
  }
  return out;
}

/** Özel günler + acenteye özel günler + Sigorta Sözlüğü, tarih sırasıyla. */
export async function loadOccurrences(db: SQLiteDatabase, from: IsoDate, days: number): Promise<Occurrence[]> {
  const [disabled, custom] = await Promise.all([loadDisabled(db), getCustomDays(db)]);
  const base = upcomingOccurrences(allDefinitions(custom), { from, days, disabled });
  const gloss = await glossaryOccurrences(db, from, days);
  const products = await productOccurrences(db, from, days);
  return [...base, ...gloss, ...products].sort((a, b) => (a.start === b.start ? a.name.localeCompare(b.name, 'tr') : a.start < b.start ? -1 : 1));
}

/** Belirli bir günün (kimlik + başlangıç) bilgisi; ekranlar arası geçişte kullanılır. */
export async function findOccurrence(db: SQLiteDatabase, dayId: string, start: IsoDate): Promise<Occurrence | null> {
  if (isProductDay(dayId)) {
    await loadProducts(db);
    return productDayOccurrence(dayId, start);
  }
  if (isGlossaryDay(dayId)) {
    const term = findTerm(dayId.slice(GLOSSARY_PREFIX.length));
    return term ? glossaryOccurrence(term, start) : null;
  }
  const custom = await getCustomDays(db);
  return upcomingOccurrences(allDefinitions(custom), { from: addDays(start, -1), days: 3 }).find((x) => x.dayId === dayId && x.start === start) ?? null;
}
