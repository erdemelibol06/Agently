import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { DEVICE_SETTINGS, type BackupFile, type Row } from './backup';

/**
 * Telefon ↔ web eşitlemesi için saf yardımcılar. Eşitlenen şey yedekteki tabloların aynısıdır (görseller ayrı eşitlenir).
 * Cihaza özel ayarlar (eşitleme durumu, cihaza bağlı bağlantılar) eşitlemeye girmez ve uygulanırken korunur.
 */
export const SYNC_KEYS = { version: 'sync_version', hash: 'sync_hash', at: 'sync_at', url: 'sync_url', enabled: 'sync_enabled' } as const;
export const SYNC_LOCAL_SETTINGS: string[] = [...Object.values(SYNC_KEYS), ...DEVICE_SETTINGS, 'backup_last', 'automation_ig_sent', 'automation_li_sent', 'automation_prod_sent'];

/** Eşitlenecek tablolar: cihaza özel ayarlar çıkarılmış, sıralı (aynı veri → aynı metin → aynı özet). */
export function syncTables(tables: Record<string, Row[]>): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  for (const name of Object.keys(tables).sort()) {
    let rows = tables[name];
    if (name === 'app_settings') rows = rows.filter((r) => !SYNC_LOCAL_SETTINGS.includes(String(r.key)));
    out[name] = rows;
  }
  return out;
}

/**
 * Kendiliğinden sık değişen önbellek ve sayaçlar: eşitlenir ama "bu cihazda değişiklik var" sayılmaz
 * (yoksa iki cihaz açıkken sürekli çakışma çıkar).
 */
export const VOLATILE_SETTINGS = ['fx_usd_try', 'ig_tag_cache', 'stats_auto_at', 'history_scan_day', 'scene_tr_cache', 'ad_scene_en', 'media_dedupe_report', 'weekly_summary'];
export const VOLATILE_TABLES = ['trends', 'ai_usage', 'post_stats', 'image_stats', 'source_scans'];

/** Değişiklik özeti için anlamlı içerik (önbellekler hariç). */
export function hashInput(tables: Record<string, Row[]>): string {
  const t: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(tables)) {
    if (VOLATILE_TABLES.includes(name)) continue;
    t[name] = name === 'app_settings' ? rows.filter((r) => !VOLATILE_SETTINGS.includes(String(r.key))) : rows;
  }
  return JSON.stringify(t);
}

/** Değişiklik algılamak için hızlı özet (FNV-1a, iki 32 bitlik tur). Güvenlik amaçlı değildir. */
export function contentHash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function encodeSnapshot(b: BackupFile): Uint8Array {
  return gzipSync(strToU8(JSON.stringify(b)), { level: 6 });
}

export function decodeSnapshot(bytes: Uint8Array): unknown {
  return JSON.parse(strFromU8(gunzipSync(bytes)));
}

/** Ne yapılmalı? (yerel değişiklik var mı, sunucuda daha yeni sürüm var mı) */
export type SyncAction = 'none' | 'push' | 'pull' | 'conflict';
export function decideSync(o: { localVersion: number; serverVersion: number; dirty: boolean }): SyncAction {
  if (o.serverVersion > o.localVersion) return o.dirty ? 'conflict' : 'pull';
  if (o.dirty) return 'push';
  return 'none';
}
