import type { SQLiteDatabase } from 'expo-sqlite';
import config from '@/config/kaynaklar.json';
import { getSetting, setSetting } from '@/db/repositories';
import { extractLinks, filterSourceLinks, findListingLink, type SourceDef, type SourceLink } from '@/lib/sources';

export const SOURCES: SourceDef[] = config.sources as SourceDef[];

export interface SourceItem {
  url: string;
  sourceId: string;
  title: string;
  firstSeen: string;
  isNew: boolean;
}

export interface SourceScan {
  sourceId: string;
  scannedAt: string;
  ok: boolean;
  itemCount: number;
  newCount: number;
  error: string | null;
}

const REMINDER_KEY = 'sources_monthly_reminder';

export async function getReminderEnabled(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, REMINDER_KEY)) !== 'off';
}

export async function setReminderEnabled(db: SQLiteDatabase, v: boolean): Promise<void> {
  await setSetting(db, REMINDER_KEY, v ? 'on' : 'off');
}

export async function getSourceItems(db: SQLiteDatabase): Promise<SourceItem[]> {
  const rows = await db.getAllAsync<{ url: string; source_id: string; title: string; first_seen: string; is_new: number }>(
    'SELECT * FROM source_items ORDER BY is_new DESC, first_seen DESC, title',
  );
  return rows.map((r) => ({ url: r.url, sourceId: r.source_id, title: r.title, firstSeen: r.first_seen, isNew: r.is_new === 1 }));
}

export async function getScans(db: SQLiteDatabase): Promise<SourceScan[]> {
  const rows = await db.getAllAsync<{ source_id: string; scanned_at: string; ok: number; item_count: number; new_count: number; error: string | null }>(
    'SELECT * FROM source_scans',
  );
  return rows.map((r) => ({ sourceId: r.source_id, scannedAt: r.scanned_at, ok: r.ok === 1, itemCount: r.item_count, newCount: r.new_count, error: r.error }));
}

async function fetchHtml(url: string, timeoutMs = 20_000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'text/html', 'Accept-Language': 'tr-TR,tr;q=0.9' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('Zaman aşımı');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Liste sayfası açılmazsa ya da boşsa, ana sayfadaki bağlantıdan liste sayfası bulunur. */
async function scanSource(src: SourceDef): Promise<SourceLink[]> {
  let firstError: unknown = null;
  try {
    const items = filterSourceLinks(extractLinks(await fetchHtml(src.url), src.url), src);
    if (items.length > 0) return items;
  } catch (e) {
    firstError = e;
  }
  const home = await fetchHtml(src.home);
  const listing = findListingLink(extractLinks(home, src.home), src.linkText);
  if (!listing) {
    if (firstError) throw firstError;
    return [];
  }
  return filterSourceLinks(extractLinks(await fetchHtml(listing), listing), { ...src, url: listing });
}

export interface ScanProgress {
  done: number;
  total: number;
  current: string | null;
}

/** Tüm kaynakları tarar; yeni bulunanlar "yeni" işaretlenir (önceki yeniler okunmuş sayılır). */
export async function scanAll(db: SQLiteDatabase, onProgress?: (p: ScanProgress) => void): Promise<{ newCount: number; failed: number }> {
  const now = new Date().toISOString();
  const knownRows = await db.getAllAsync<{ url: string }>('SELECT url FROM source_items');
  const known = new Set(knownRows.map((r) => r.url));
  const firstScan = known.size === 0;
  await db.runAsync('UPDATE source_items SET is_new = 0');
  let newCount = 0;
  let failed = 0;
  for (let i = 0; i < SOURCES.length; i++) {
    const src = SOURCES[i];
    onProgress?.({ done: i, total: SOURCES.length, current: src.name });
    try {
      const items = await scanSource(src);
      let fresh = 0;
      for (const it of items) {
        if (known.has(it.url)) continue;
        known.add(it.url);
        fresh++;
        // İlk taramada her şey yeni görünmesin.
        await db.runAsync('INSERT OR IGNORE INTO source_items (url, source_id, title, first_seen, is_new) VALUES (?, ?, ?, ?, ?)', it.url, src.id, it.title, now, firstScan ? 0 : 1);
      }
      if (!firstScan) newCount += fresh;
      await db.runAsync(
        'INSERT OR REPLACE INTO source_scans (source_id, scanned_at, ok, item_count, new_count, error) VALUES (?, ?, 1, ?, ?, NULL)',
        src.id,
        now,
        items.length,
        firstScan ? 0 : fresh,
      );
    } catch (e) {
      failed++;
      await db.runAsync(
        'INSERT OR REPLACE INTO source_scans (source_id, scanned_at, ok, item_count, new_count, error) VALUES (?, ?, 0, 0, 0, ?)',
        src.id,
        now,
        (e instanceof Error ? e.message : String(e)).slice(0, 200),
      );
    }
  }
  onProgress?.({ done: SOURCES.length, total: SOURCES.length, current: null });
  return { newCount, failed };
}
