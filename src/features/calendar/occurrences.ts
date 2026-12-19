import type { SQLiteDatabase } from 'expo-sqlite';
import glossaryConfig from '@/config/sigortaSozlugu.json';
import { getCustomDays } from '@/db/calendarRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { addDays, todayIso, upcomingOccurrences, type IsoDate, type Occurrence } from '@/lib/calendar/engine';
import {
  assignTerms,
  forwardSlot,
  shiftTerms,
  GLOSSARY_PREFIX,
  glossarySlots,
  nextWeekday,
  parseGlossaryPrefs,
  mergeTerms,
  type GlossaryPrefs,
  type GlossaryTerm,
  type TermEntry,
  samePrefs,
  missedTerms,
  parseRound,
  roundOrder,
  usedInRound,
  type GlossaryRound,
  type MissedTerm,
} from '@/lib/glossary';
import { notifyGlossaryReview } from '@/lib/notifications';
import { allDefinitions, loadDayScenes, loadDisabled } from './definitions';
import { isProductDay, loadProducts, productDayOccurrence, productOccurrences } from '@/features/products/productService';
import { isStoryDay, parseStoryPrefs, STORY_DAYS, STORY_PREFS_KEY, storyOccurrence, storyOccurrences, storySeriesOf, type WeeklyStoryPrefs } from '@/lib/weeklyStories';

export async function loadStoryPrefs(db: SQLiteDatabase): Promise<WeeklyStoryPrefs> {
  return parseStoryPrefs(await getSetting(db, STORY_PREFS_KEY).catch(() => null));
}

/** Kapatılan seri Havuz'da gizlenir; üretilmiş görselleri silinmez (yeniden açılınca geri gelir). */
export async function saveStoryPrefs(db: SQLiteDatabase, prefs: WeeklyStoryPrefs): Promise<void> {
  await setSetting(db, STORY_PREFS_KEY, JSON.stringify(prefs));
}

/** Uygulamayla gelen hazır terimler. */
export const BUILTIN_TERMS: GlossaryTerm[] = glossaryConfig.terms as GlossaryTerm[];
const PREFS_KEY = 'glossary_prefs';
const HIDDEN_KEY = 'glossary_hidden';
const ROUND_KEY = 'glossary_round';
/** Terimler bitti, yeni tur kullanıcının kontrolünü bekliyor. */
const REVIEW_KEY = 'glossary_review';

/* ---------- Terim listesi (hazır + eklenen/düzenlenen, çıkarılanlar işaretli) ---------- */

let termEntries: TermEntry[] = mergeTerms(BUILTIN_TERMS, [], new Set());

async function loadHiddenTerms(db: SQLiteDatabase): Promise<Set<string>> {
  try {
    return new Set(JSON.parse((await getSetting(db, HIDDEN_KEY)) ?? '[]'));
  } catch {
    return new Set();
  }
}

export async function loadTerms(db: SQLiteDatabase): Promise<TermEntry[]> {
  const [rows, hidden] = await Promise.all([db.getAllAsync<{ data: string }>('SELECT data FROM user_terms ORDER BY updated_at'), loadHiddenTerms(db)]);
  const user: GlossaryTerm[] = [];
  for (const r of rows) {
    try {
      user.push(JSON.parse(r.data));
    } catch {
      // bozuk kayıt atlanır
    }
  }
  termEntries = mergeTerms(BUILTIN_TERMS, user, hidden);
  return termEntries;
}

export function termEntriesNow(): TermEntry[] {
  return termEntries;
}

/** Seride olan terimler (çıkarılanlar hariç), sırasıyla. */
export function activeTerms(): GlossaryTerm[] {
  return termEntries.filter((e) => !e.hidden).map((e) => e.term);
}

export function findTerm(id: string): GlossaryTerm | undefined {
  return termEntries.find((e) => e.term.id === id)?.term;
}

export function findTermEntry(id: string): TermEntry | undefined {
  return termEntries.find((e) => e.term.id === id);
}

/** Çıkarılan terimin gelecekteki, henüz görseli olmayan günleri silinir; seri sıradakiyle devam eder. */
async function dropFutureTermSlots(db: SQLiteDatabase, termId: string): Promise<void> {
  await db.runAsync(
    `DELETE FROM glossary_slots WHERE date >= ? AND term_id = ?
     AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.day_id = 'sozluk-' || glossary_slots.term_id AND p.occ_start = glossary_slots.date)
     AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = 'sozluk-' || glossary_slots.term_id AND i.occ_start = glossary_slots.date)`,
    todayIso(),
    termId,
  );
}

export async function setTermHidden(db: SQLiteDatabase, termId: string, hide: boolean): Promise<void> {
  const hidden = await loadHiddenTerms(db);
  if (hide) hidden.add(termId);
  else hidden.delete(termId);
  await setSetting(db, HIDDEN_KEY, JSON.stringify([...hidden]));
  if (hide) await dropFutureTermSlots(db, termId);
  await loadTerms(db);
}

export async function saveUserTerm(db: SQLiteDatabase, term: GlossaryTerm): Promise<void> {
  await db.runAsync(
    "INSERT INTO user_terms (id, data, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
    term.id,
    JSON.stringify(term),
  );
  await loadTerms(db);
}

/** Eklenen terim silinir; düzenlenmiş hazır terim ilk hâline döner. */
export async function deleteUserTerm(db: SQLiteDatabase, termId: string): Promise<void> {
  await db.runAsync('DELETE FROM user_terms WHERE id = ?', termId);
  if (!BUILTIN_TERMS.some((t) => t.id === termId)) {
    await dropFutureTermSlots(db, termId);
    const hidden = await loadHiddenTerms(db);
    if (hidden.delete(termId)) await setSetting(db, HIDDEN_KEY, JSON.stringify([...hidden]));
  }
  await loadTerms(db);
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
  // Ayar değişmediyse hiçbir şeye dokunulmaz: aksi halde görseli henüz gelmemiş (ör. yenilenen) günlere başka terim atanırdı.
  if (samePrefs(await loadGlossaryPrefs(db), prefs)) return;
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
  const rows = await db.getAllAsync<{ date: string; term_id: string }>('SELECT date, term_id FROM glossary_slots ORDER BY date');
  return new Map(rows.map((r) => [r.date, r.term_id]));
}

export async function loadRound(db: SQLiteDatabase): Promise<GlossaryRound> {
  return parseRound(await getSetting(db, ROUND_KEY));
}

export interface GlossaryReview {
  /** Kontrolün oluştuğu gün. */
  at: IsoDate;
  /** Yeni turun ilk tarihi (önerilen). */
  nextStart: IsoDate;
  missed: MissedTerm[];
}

export async function loadGlossaryReview(db: SQLiteDatabase): Promise<GlossaryReview | null> {
  try {
    const v = JSON.parse((await getSetting(db, REVIEW_KEY)) ?? 'null') as GlossaryReview | null;
    return v && Array.isArray(v.missed) && typeof v.nextStart === 'string' ? v : null;
  } catch {
    return null;
  }
}

async function findMissed(db: SQLiteDatabase, round: GlossaryRound, assigned: ReadonlyMap<IsoDate, string>): Promise<MissedTerm[]> {
  const rows = await db.getAllAsync<{ day_id: string; occ_start: string; status: string }>("SELECT day_id, occ_start, status FROM posts WHERE day_id LIKE 'sozluk-%'");
  const hidden = termEntries.filter((e) => e.hidden).map((e) => e.term.id);
  return missedTerms({
    assigned,
    start: round.start,
    today: todayIso(),
    posts: rows.map((r) => ({ termId: r.day_id.slice(GLOSSARY_PREFIX.length), occStart: r.occ_start, shared: r.status === 'shared' })),
    hiddenIds: hidden,
  }).filter((m) => !!findTerm(m.termId));
}

/**
 * Yeni turu başlatır. `firstIds`: atlananlardan seçilenler; yeni turun başına alınır (çıkarılmışsa seriye geri döner).
 * Tur, önerilen tarihte (geçmişse bugünden) başlar.
 */
export async function startNewRound(db: SQLiteDatabase, firstIds: string[]): Promise<void> {
  const review = await loadGlossaryReview(db);
  const round = await loadRound(db);
  const today = todayIso();
  const start = review && review.nextStart > today ? review.nextStart : today;
  const hidden = await loadHiddenTerms(db);
  let changed = false;
  for (const id of firstIds) if (hidden.delete(id)) changed = true;
  if (changed) await setSetting(db, HIDDEN_KEY, JSON.stringify([...hidden]));
  await setSetting(db, ROUND_KEY, JSON.stringify({ start, order: firstIds, n: round.n + 1 } satisfies GlossaryRound));
  await db.runAsync('DELETE FROM app_settings WHERE key = ?', REVIEW_KEY);
  await loadTerms(db);
}

async function glossaryOccurrences(db: SQLiteDatabase, from: IsoDate, days: number): Promise<Occurrence[]> {
  let prefs = await loadGlossaryPrefs(db);
  await loadTerms(db);
  if (!prefs.enabled) return [];
  if (!prefs.anchor) {
    prefs = { ...prefs, anchor: nextWeekday(todayIso(), prefs.weekday) };
    await setSetting(db, PREFS_KEY, JSON.stringify(prefs));
  }
  const slots = glossarySlots(prefs, from, days);
  const assigned = await getGlossaryAssignments(db);
  const activeIds = activeTerms().map((t) => t.id);
  let round = await loadRound(db);
  let result = assignTerms(slots, assigned, roundOrder(round, activeIds), usedInRound(assigned, round.start));
  const empty = slots.find((d) => !result.has(d) && d >= todayIso());
  if (empty && activeIds.length > 0 && !(await loadGlossaryReview(db))) {
    // Terimler bitti. Gözden kaçan yoksa yeni tur kendiliğinden başlar; varsa kullanıcıya sorulur (o zamana kadar yeni tarih atanmaz).
    const missed = await findMissed(db, round, assigned);
    if (missed.length === 0) {
      round = { start: empty, order: [], n: round.n + 1 };
      await setSetting(db, ROUND_KEY, JSON.stringify(round));
      result = assignTerms(slots, assigned, roundOrder(round, activeIds), usedInRound(assigned, round.start));
    } else {
      await setSetting(db, REVIEW_KEY, JSON.stringify({ at: todayIso(), nextStart: empty, missed } satisfies GlossaryReview));
      await notifyGlossaryReview(missed.length);
    }
  }
  const out: Occurrence[] = [];
  for (const [date, termId] of result) {
    const term = findTerm(termId);
    if (!term) continue;
    if (!assigned.has(date)) await db.runAsync('INSERT OR IGNORE INTO glossary_slots (date, term_id) VALUES (?, ?)', date, termId);
    out.push(glossaryOccurrence(term, date));
  }
  return out;
}

/**
 * Terimi yakın bir seri tarihine almak için plan (değişiklik yapmaz). `days`: üretim penceresi.
 * null: seri kapalı ya da pencerede içeriği olmayan tarih yok.
 */
export async function planTermForward(db: SQLiteDatabase, termId: string, days: number): Promise<{ date: IsoDate; replaced: GlossaryTerm | null } | null> {
  const dates = (await glossaryOccurrences(db, todayIso(), days)).map((o) => o.start);
  const rows = await db.getAllAsync<{ d: string }>(
    `SELECT occ_start AS d FROM pool_items WHERE day_id LIKE 'sozluk-%' UNION SELECT occ_start AS d FROM posts WHERE day_id LIKE 'sozluk-%'`,
  );
  const r = forwardSlot(dates, await getGlossaryAssignments(db), termId, new Set(rows.map((x) => x.d)));
  return r ? { date: r.date, replaced: r.replaced ? (findTerm(r.replaced) ?? null) : null } : null;
}

/** Terimi tarihe yerleştirir; o tarihten sonraki (içeriği olmayan) terimler sırasını koruyarak birer tarih kayar. */
export async function moveTermTo(db: SQLiteDatabase, termId: string, date: IsoDate): Promise<void> {
  const rows = await db.getAllAsync<{ date: string; term_id: string }>(
    `SELECT date, term_id FROM glossary_slots WHERE date >= ?
     AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.day_id = 'sozluk-' || glossary_slots.term_id AND p.occ_start = glossary_slots.date)
     AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = 'sozluk-' || glossary_slots.term_id AND i.occ_start = glossary_slots.date)
     ORDER BY date`,
    date,
  );
  if (rows[0]?.date !== date || rows[0].term_id === termId) return;
  // Terimin bu tarihten önceki boş eski yeri de bırakılır.
  await db.runAsync(
    `DELETE FROM glossary_slots WHERE date >= ? AND date < ? AND term_id = ?
     AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = 'sozluk-' || glossary_slots.term_id AND i.occ_start = glossary_slots.date)`,
    todayIso(),
    date,
    termId,
  );
  const next = shiftTerms(rows.map((r) => ({ date: r.date, termId: r.term_id })), termId);
  for (const r of rows) {
    const nt = next.get(r.date);
    if (!nt || nt === r.term_id) continue;
    await db.runAsync('UPDATE glossary_slots SET term_id = ? WHERE date = ?', nt, r.date);
    // Eski terimin bu tarihteki taslak durumu ve metni (görseli yok) temizlenir.
    const dayId = `${GLOSSARY_PREFIX}${r.term_id}`;
    await db.runAsync('DELETE FROM pool_days WHERE day_id = ? AND occ_start = ?', dayId, r.date);
    await db.runAsync('DELETE FROM pool_texts WHERE day_id = ? AND occ_start = ?', dayId, r.date);
  }
}

/** Özel günler + acenteye özel günler + Sigorta Sözlüğü, tarih sırasıyla. */
export async function loadOccurrences(db: SQLiteDatabase, from: IsoDate, days: number): Promise<Occurrence[]> {
  const [disabled, custom, scenes] = await Promise.all([loadDisabled(db), getCustomDays(db), loadDayScenes(db)]);
  const base = upcomingOccurrences(allDefinitions(custom, scenes), { from, days, disabled });
  const gloss = await glossaryOccurrences(db, from, days);
  const products = await productOccurrences(db, from, days);
  const stories = storyOccurrences(await loadStoryPrefs(db), from, days);
  return [...base, ...gloss, ...products, ...stories].sort((a, b) => (a.start === b.start ? a.name.localeCompare(b.name, 'tr') : a.start < b.start ? -1 : 1));
}

/**
 * Havuz'un günleri: önümüzdeki `days` gün + erken üretim istenen daha uzak günler
 * (Havuz'da kaydı ya da görseli olan, pencere dışındaki günler; kapatılan günler hariç).
 */
export async function loadPoolOccurrences(db: SQLiteDatabase, from: IsoDate, days: number): Promise<Occurrence[]> {
  const loaded = await loadOccurrences(db, from, days);
  // Haftalık hikâyeler daha uzun süre (yaklaşık 4 ay) önceden hazırlanır.
  const later = STORY_DAYS > days ? storyOccurrences(await loadStoryPrefs(db), addDays(from, days + 1), STORY_DAYS - days - 1) : [];
  const base = [...loaded, ...later];
  const end = addDays(from, Math.max(days, STORY_DAYS));
  const rows = await db.getAllAsync<{ day_id: string; occ_start: string }>(
    'SELECT day_id, occ_start FROM pool_days WHERE occ_start > ? UNION SELECT day_id, occ_start FROM pool_items WHERE occ_start > ?',
    end,
    end,
  );
  if (rows.length === 0) return later.length ? base.sort(byDate) : base;
  const have = new Set(base.map((o) => `${o.dayId}@${o.start}`));
  const disabled = await loadDisabled(db);
  const sp = await loadStoryPrefs(db);
  const storyOn = (dayId: string) => sp.enabled && (storySeriesOf(dayId) === 'pazartesi' ? sp.monday : sp.friday);
  const extra: Occurrence[] = [];
  for (const r of rows) {
    if (have.has(`${r.day_id}@${r.occ_start}`) || disabled.has(r.day_id)) continue;
    if (isStoryDay(r.day_id) && !storyOn(r.day_id)) continue;
    const o = await findOccurrence(db, r.day_id, r.occ_start);
    if (o) extra.push(o);
  }
  return [...base, ...extra].sort(byDate);
}

const byDate = (a: Occurrence, b: Occurrence) => (a.start === b.start ? a.name.localeCompare(b.name, 'tr') : a.start < b.start ? -1 : 1);

/** Belirli bir günün (kimlik + başlangıç) bilgisi; ekranlar arası geçişte kullanılır. */
export async function findOccurrence(db: SQLiteDatabase, dayId: string, start: IsoDate): Promise<Occurrence | null> {
  if (isProductDay(dayId)) {
    await loadProducts(db);
    return productDayOccurrence(dayId, start);
  }
  if (isStoryDay(dayId)) {
    const id = storySeriesOf(dayId);
    return id ? storyOccurrence(id, start) : null;
  }
  if (isGlossaryDay(dayId)) {
    await loadTerms(db);
    const term = findTerm(dayId.slice(GLOSSARY_PREFIX.length));
    return term ? glossaryOccurrence(term, start) : null;
  }
  const [custom, scenes] = await Promise.all([getCustomDays(db), loadDayScenes(db)]);
  return upcomingOccurrences(allDefinitions(custom, scenes), { from: addDays(start, -1), days: 3 }).find((x) => x.dayId === dayId && x.start === start) ?? null;
}
