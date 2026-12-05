import type { SQLiteDatabase } from 'expo-sqlite';
import config from '@/config/sigortaUrunleri.json';
import { getSetting, setSetting } from '@/db/repositories';
import { getSourceItems, type SourceItem } from '@/features/sources/sourceService';
import { todayIso, type IsoDate, type Occurrence } from '@/lib/calendar/engine';
import { assignTerms, glossarySlots, nextWeekday, parseGlossaryPrefs, type GlossaryPrefs } from '@/lib/glossary';
import {
  parseProductDayId,
  productAlerts,
  productDayId,
  productOccurrence,
  seriesOrder,
  type Product,
  type ProductConfig,
  type ProductTopic,
  type SourceItemLike,
} from '@/lib/products';

export const PRODUCT_CONFIG = config as unknown as ProductConfig;
export const PRODUCTS: Product[] = PRODUCT_CONFIG.products;

export function findProduct(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

export function isProductDay(dayId: string): boolean {
  return parseProductDayId(dayId) !== null;
}

/** Gün kimliğinden ürün ve konu; tanımsızsa null. */
export function productOf(dayId: string): { product: Product; topic: ProductTopic } | null {
  const r = parseProductDayId(dayId);
  const product = r && findProduct(r.productId);
  return r && product ? { product, topic: r.topic } : null;
}

export function productDayOccurrence(dayId: string, date: IsoDate): Occurrence | null {
  const r = productOf(dayId);
  return r ? productOccurrence(PRODUCT_CONFIG, r.product, r.topic, date) : null;
}

/* ---------- Haftalık seri ---------- */

const SERIES_KEY = 'product_series';
/** Varsayılan: her pazartesi bir ürün içeriği. */
const DEFAULT_SERIES: GlossaryPrefs = { enabled: true, weekday: 1, everyWeeks: 1, anchor: null };

export async function loadSeriesPrefs(db: SQLiteDatabase): Promise<GlossaryPrefs> {
  const raw = await getSetting(db, SERIES_KEY);
  return raw ? parseGlossaryPrefs(raw) : { ...DEFAULT_SERIES };
}

/** Ayar değişince gelecekteki, henüz görseli olmayan seri atamaları silinir. */
export async function saveSeriesPrefs(db: SQLiteDatabase, prefs: GlossaryPrefs): Promise<void> {
  const today = todayIso();
  await setSetting(db, SERIES_KEY, JSON.stringify({ ...prefs, anchor: prefs.enabled ? nextWeekday(today, prefs.weekday) : prefs.anchor }));
  await db.runAsync(
    `DELETE FROM product_slots WHERE origin = 'seri' AND date >= ?
     AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.day_id = product_slots.day_id AND p.occ_start = product_slots.date)
     AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = product_slots.day_id AND i.occ_start = product_slots.date)`,
    today,
  );
}

interface SlotRow {
  date: string;
  day_id: string;
  origin: 'manual' | 'seri';
  skipped: number;
}

/** [from, from+days] aralığındaki ürün içerikleri: elle planlananlar + haftalık seri. */
export async function productOccurrences(db: SQLiteDatabase, from: IsoDate, days: number): Promise<Occurrence[]> {
  let prefs = await loadSeriesPrefs(db);
  if (prefs.enabled && !prefs.anchor) {
    prefs = { ...prefs, anchor: nextWeekday(todayIso(), prefs.weekday) };
    await setSetting(db, SERIES_KEY, JSON.stringify(prefs));
  }
  const rows = await db.getAllAsync<SlotRow>('SELECT date, day_id, origin, skipped FROM product_slots');
  if (prefs.enabled) {
    const assigned = new Map(rows.filter((r) => r.origin === 'seri').map((r) => [r.date, r.day_id] as const));
    const result = assignTerms(glossarySlots(prefs, from, days), assigned, seriesOrder(PRODUCTS));
    for (const [date, dayId] of result) {
      if (assigned.has(date)) continue;
      await db.runAsync("INSERT OR IGNORE INTO product_slots (date, day_id, origin) VALUES (?, ?, 'seri')", date, dayId);
      rows.push({ date, day_id: dayId, origin: 'seri', skipped: 0 });
    }
  }
  const end = new Date(Date.parse(`${from}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);
  const out: Occurrence[] = [];
  for (const r of rows) {
    if (r.skipped || r.date < from || r.date > end) continue;
    if (r.origin === 'seri' && !prefs.enabled) continue;
    const o = productDayOccurrence(r.day_id, r.date);
    if (o) out.push(o);
  }
  return out;
}

/** Ürün ekranından belirli bir güne içerik planlar. */
export async function planProductContent(db: SQLiteDatabase, productId: string, topic: ProductTopic, date: IsoDate): Promise<string> {
  const dayId = productDayId(productId, topic);
  await db.runAsync(
    "INSERT INTO product_slots (date, day_id, origin, skipped) VALUES (?, ?, 'manual', 0) ON CONFLICT(date, day_id) DO UPDATE SET skipped = 0",
    date,
    dayId,
  );
  return dayId;
}

/** Havuz'dan "Kaldır": içerik takvimden çıkar (seride sıradaki konu bir sonraki haftaya geçer). */
export async function skipProductContent(db: SQLiteDatabase, dayId: string, date: IsoDate): Promise<void> {
  await db.runAsync('UPDATE product_slots SET skipped = 1 WHERE day_id = ? AND date = ?', dayId, date);
}

/* ---------- Mevzuat (kaynak güncelleme) bağlantısı ---------- */

const ACK_KEY = 'product_source_ack';

async function loadAcks(db: SQLiteDatabase): Promise<Record<string, string>> {
  try {
    return JSON.parse((await getSetting(db, ACK_KEY)) ?? '{}');
  } catch {
    return {};
  }
}

export interface ProductSourceStatus {
  alerts: SourceItemLike[];
  /** Son kaynak taraması yapılmış mı? */
  scanned: boolean;
}

export async function productSourceStatus(db: SQLiteDatabase, products: Product[] = PRODUCTS): Promise<Map<string, ProductSourceStatus>> {
  const [items, acks] = await Promise.all([getSourceItems(db), loadAcks(db)]);
  const out = new Map<string, ProductSourceStatus>();
  for (const p of products) out.set(p.id, { alerts: productAlerts(p, items, acks[p.id] ?? null), scanned: items.length > 0 });
  return out;
}

/** "Bilgileri kontrol ettim": bu ürünün uyarıları kapanır (yeni başlıklar çıkarsa yeniden uyarır). */
export async function acknowledgeProductSources(db: SQLiteDatabase, productId: string): Promise<void> {
  const acks = await loadAcks(db);
  acks[productId] = new Date().toISOString();
  await setSetting(db, ACK_KEY, JSON.stringify(acks));
}

export type { SourceItem };
