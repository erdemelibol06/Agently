import type { SQLiteDatabase } from 'expo-sqlite';
import config from '@/config/sigortaUrunleri.json';
import campaignConfig from '@/config/donemselKampanyalar.json';
import { applyCampaign, campaignAt, campaignsInRange, CAMPAIGNS_OFF_KEY, nextCampaignDate, type Campaign } from '@/lib/campaigns';
import { getSetting, setSetting } from '@/db/repositories';
import { getSourceItems, type SourceItem } from '@/features/sources/sourceService';
import { todayIso, type IsoDate, type Occurrence } from '@/lib/calendar/engine';
import { assignTerms, glossarySlots, nextWeekday, parseGlossaryPrefs, samePrefs, type GlossaryPrefs } from '@/lib/glossary';
import {
  mergeProducts,
  withAddedScenes,
  parseProductDayId,
  PRODUCT_PREFIX,
  productAlerts,
  productDayId,
  productOccurrence,
  seriesOrder,
  type Product,
  type ProductEntry,
  type ProductConfig,
  type ProductTopic,
  type SourceItemLike,
} from '@/lib/products';
import { exclusiveTx } from '@/db/tx';

export const PRODUCT_CONFIG = config as unknown as ProductConfig;
/** Uygulamayla gelen hazır ürünler. */
export const BUILTIN_PRODUCTS: Product[] = PRODUCT_CONFIG.products;

/* ---------- Ürün listesi (hazır + kullanıcının ekledikleri/düzenledikleri) ---------- */

const HIDDEN_KEY = 'product_hidden';
let entries: ProductEntry[] = mergeProducts(BUILTIN_PRODUCTS, [], new Set());

async function loadHidden(db: SQLiteDatabase): Promise<Set<string>> {
  try {
    return new Set(JSON.parse((await getSetting(db, HIDDEN_KEY)) ?? '[]'));
  } catch {
    return new Set();
  }
}

/** Ürünleri veri tabanından yükler; eşzamanlı yardımcılar (findProduct, productOf) bu listeyi kullanır. */
export async function loadProducts(db: SQLiteDatabase): Promise<ProductEntry[]> {
  const [rows, hidden] = await Promise.all([db.getAllAsync<{ data: string }>('SELECT data FROM user_products ORDER BY updated_at'), loadHidden(db)]);
  const user: Product[] = [];
  for (const r of rows) {
    try {
      user.push(JSON.parse(r.data));
    } catch {
      // bozuk kayıt atlanır
    }
  }
  await addNewScenesOnce(db, user);
  entries = mergeProducts(BUILTIN_PRODUCTS, user, hidden);
  return entries;
}

/** Hazır ürünlere Aralık 2026'da eklenen görsel sahneleri (her ürün en az 30) düzenlenmiş ürünlere bir kez aktarılır. */
const SCENES_VERSION = 2;
const SCENES_KEY = `product_scenes_v${SCENES_VERSION}`;
async function addNewScenesOnce(db: SQLiteDatabase, user: Product[]): Promise<void> {
  if (await getSetting(db, SCENES_KEY)) return;
  for (let i = 0; i < user.length; i++) {
    const b = BUILTIN_PRODUCTS.find((x) => x.id === user[i].id);
    if (!b) continue;
    const next = withAddedScenes(user[i], b, SCENES_VERSION);
    if (next === user[i]) continue;
    await db.runAsync("UPDATE user_products SET data = ?, updated_at = datetime('now') WHERE id = ?", JSON.stringify(next), next.id);
    user[i] = next;
  }
  await setSetting(db, SCENES_KEY, '1');
}

export function productEntries(): ProductEntry[] {
  return entries;
}

export function findProduct(id: string): Product | undefined {
  return entries.find((e) => e.product.id === id)?.product;
}

export function findEntry(id: string): ProductEntry | undefined {
  return entries.find((e) => e.product.id === id);
}

export function builtinProduct(id: string): Product | undefined {
  return BUILTIN_PRODUCTS.find((p) => p.id === id);
}

/** Paylaşım dışı bırakılan ürünün gelecekteki, henüz görseli olmayan seri günleri silinir. */
async function dropFutureSlots(db: SQLiteDatabase, productId: string): Promise<void> {
  await db.runAsync(
    `DELETE FROM product_slots WHERE date >= ? AND day_id LIKE ?
     AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.day_id = product_slots.day_id AND p.occ_start = product_slots.date)
     AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = product_slots.day_id AND i.occ_start = product_slots.date)`,
    todayIso(),
    `${PRODUCT_PREFIX}${productId}.%`,
  );
}

export async function setProductHidden(db: SQLiteDatabase, productId: string, hide: boolean): Promise<void> {
  const hidden = await loadHidden(db);
  if (hide) hidden.add(productId);
  else hidden.delete(productId);
  await setSetting(db, HIDDEN_KEY, JSON.stringify([...hidden]));
  if (hide) await dropFutureSlots(db, productId);
  await loadProducts(db);
}

/** Yeni ürün ya da hazır ürünün düzenlenmiş hâli kaydedilir. */
export async function saveUserProduct(db: SQLiteDatabase, product: Product): Promise<void> {
  await db.runAsync(
    "INSERT INTO user_products (id, data, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
    product.id,
    JSON.stringify(product),
  );
  await loadProducts(db);
}

/** Eklenen ürün silinir; düzenlenmiş hazır ürün ilk hâline döner. */
export async function deleteUserProduct(db: SQLiteDatabase, productId: string): Promise<void> {
  await db.runAsync('DELETE FROM user_products WHERE id = ?', productId);
  if (!builtinProduct(productId)) {
    await dropFutureSlots(db, productId);
    const hidden = await loadHidden(db);
    if (hidden.delete(productId)) await setSetting(db, HIDDEN_KEY, JSON.stringify([...hidden]));
  }
  await loadProducts(db);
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
  if (!r) return null;
  const o = productOccurrence(PRODUCT_CONFIG, r.product, r.topic, date);
  const c = campaignAt(CAMPAIGNS, r.product.id, r.topic, date);
  return c ? applyCampaign(o, c, r.product.short) : o;
}

/* ---------- Dönemsel kampanyalar ---------- */

export const CAMPAIGNS: Campaign[] = campaignConfig.campaigns as Campaign[];

export async function loadCampaignsOff(db: SQLiteDatabase): Promise<string[]> {
  try {
    const v = JSON.parse((await getSetting(db, CAMPAIGNS_OFF_KEY)) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Kampanyayı açar/kapatır; kapatılan kampanyanın görseli olmayan gelecekteki yerleri silinir. */
export async function setCampaignEnabled(db: SQLiteDatabase, id: string, enabled: boolean): Promise<void> {
  const off = new Set(await loadCampaignsOff(db));
  if (enabled) off.delete(id);
  else off.add(id);
  await setSetting(db, CAMPAIGNS_OFF_KEY, JSON.stringify([...off]));
  const c = CAMPAIGNS.find((x) => x.id === id);
  if (!c || enabled) return;
  const dayId = productDayId(c.product, c.topic);
  await db.runAsync(
    `DELETE FROM product_slots WHERE origin = 'donem' AND day_id = ? AND date >= ?
     AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.day_id = product_slots.day_id AND p.occ_start = product_slots.date)
     AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = product_slots.day_id AND i.occ_start = product_slots.date)`,
    dayId,
    todayIso(),
  );
}

/**
 * Kampanyanın sıradaki tarihine içerik yeri açar (erken üretim için; tarih ne kadar uzak olursa olsun).
 * Havuz'dan kaldırılmış (atlanmış) yer yeniden açılır. Kampanya kapalıysa ya da ürünü paylaşım dışıysa null.
 */
export async function planCampaign(db: SQLiteDatabase, id: string): Promise<Occurrence | null> {
  await loadProducts(db);
  const c = CAMPAIGNS.find((x) => x.id === id);
  if (!c || (await loadCampaignsOff(db)).includes(id)) return null;
  if (!entries.some((e) => e.product.id === c.product && !e.hidden)) return null;
  const date = nextCampaignDate(c, todayIso());
  const dayId = productDayId(c.product, c.topic);
  await db.runAsync(
    "INSERT INTO product_slots (date, day_id, origin, skipped) VALUES (?, ?, 'donem', 0) ON CONFLICT(date, day_id) DO UPDATE SET skipped = 0",
    date,
    dayId,
  );
  return productDayOccurrence(dayId, date);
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
  // Ayar değişmediyse dokunulmaz (görseli yenilenen günün konusu değişmesin).
  if (samePrefs(await loadSeriesPrefs(db), prefs)) return;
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
  origin: 'manual' | 'seri' | 'donem';
  skipped: number;
}

/** [from, from+days] aralığındaki ürün içerikleri: elle planlananlar + haftalık seri. */
export async function productOccurrences(db: SQLiteDatabase, from: IsoDate, days: number): Promise<Occurrence[]> {
  await loadProducts(db);
  let prefs = await loadSeriesPrefs(db);
  if (prefs.enabled && !prefs.anchor) {
    prefs = { ...prefs, anchor: nextWeekday(todayIso(), prefs.weekday) };
    await setSetting(db, SERIES_KEY, JSON.stringify(prefs));
  }
  const rows = await db.getAllAsync<SlotRow>('SELECT date, day_id, origin, skipped FROM product_slots');
  if (prefs.enabled) {
    const assigned = new Map(rows.filter((r) => r.origin === 'seri').map((r) => [r.date, r.day_id] as const));
    const result = assignTerms(glossarySlots(prefs, from, days), assigned, seriesOrder(entries.filter((e) => !e.hidden).map((e) => e.product)));
    for (const [date, dayId] of result) {
      if (assigned.has(date)) continue;
      await db.runAsync("INSERT OR IGNORE INTO product_slots (date, day_id, origin) VALUES (?, ?, 'seri')", date, dayId);
      rows.push({ date, day_id: dayId, origin: 'seri', skipped: 0 });
    }
  }
  const end = new Date(Date.parse(`${from}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);
  // Dönemsel kampanyalar: kapatılmamış ve ürünü gizlenmemiş olanlar takvime eklenir (Havuz'dan "Kaldır" ile atlanabilir).
  const off = await loadCampaignsOff(db);
  const visible = new Set(entries.filter((e) => !e.hidden).map((e) => e.product.id));
  for (const { campaign, date } of campaignsInRange(CAMPAIGNS, from < todayIso() ? todayIso() : from, end, off)) {
    if (!visible.has(campaign.product)) continue;
    const dayId = productDayId(campaign.product, campaign.topic);
    if (rows.some((r) => r.date === date && r.day_id === dayId)) continue;
    await db.runAsync("INSERT OR IGNORE INTO product_slots (date, day_id, origin) VALUES (?, ?, 'donem')", date, dayId);
    rows.push({ date, day_id: dayId, origin: 'donem', skipped: 0 });
  }
  const offDays = new Set(CAMPAIGNS.filter((c) => off.includes(c.id)).map((c) => productDayId(c.product, c.topic)));
  const out: Occurrence[] = [];
  for (const r of rows) {
    if (r.skipped || r.date < from || r.date > end) continue;
    if (r.origin === 'seri' && !prefs.enabled) continue;
    if (r.origin === 'donem' && offDays.has(r.day_id)) continue;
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

/**
 * Ürün içeriğini başka bir güne taşır: takvimdeki yeri, Havuz'daki görselleri, metni ve seçilen saat birlikte gider.
 * Aynı konu o gün zaten planlıysa taşımaz.
 */
export async function moveProductContent(db: SQLiteDatabase, dayId: string, from: IsoDate, to: IsoDate): Promise<'ok' | 'exists'> {
  if (from === to) return 'ok';
  const clash = await db.getFirstAsync<{ x: number }>('SELECT 1 AS x FROM product_slots WHERE day_id = ? AND date = ? AND skipped = 0', dayId, to);
  if (clash) return 'exists';
  await exclusiveTx(db, async (txn) => {
    await txn.runAsync(
      "INSERT INTO product_slots (date, day_id, origin, skipped) VALUES (?, ?, 'manual', 0) ON CONFLICT(date, day_id) DO UPDATE SET skipped = 0, origin = 'manual'",
      to,
      dayId,
    );
    // Eski gün boş kalır (seride sıradaki konu kaymaz; "Kaldır" ile aynı davranış).
    await txn.runAsync('UPDATE product_slots SET skipped = 1 WHERE day_id = ? AND date = ?', dayId, from);
    await txn.runAsync('UPDATE pool_items SET occ_start = ? WHERE day_id = ? AND occ_start = ?', to, dayId, from);
    await txn.runAsync('DELETE FROM pool_texts WHERE day_id = ? AND occ_start = ?', dayId, to);
    await txn.runAsync('UPDATE pool_texts SET occ_start = ? WHERE day_id = ? AND occ_start = ?', to, dayId, from);
    await txn.runAsync('DELETE FROM pool_days WHERE day_id = ? AND occ_start = ?', dayId, to);
    await txn.runAsync('UPDATE pool_days SET occ_start = ?, occ_end = ? WHERE day_id = ? AND occ_start = ?', to, to, dayId, from);
  });
  return 'ok';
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

export async function productSourceStatus(db: SQLiteDatabase, products: Product[] = entries.map((e) => e.product)): Promise<Map<string, ProductSourceStatus>> {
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
