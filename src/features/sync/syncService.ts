import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { setRemoteMediaTarget } from '@/lib/remoteMedia';
import { getSetting, setSetting } from '@/db/repositories';
import { exclusiveTx } from '@/db/tx';
import { snapshot } from '@/features/backup/backupService';
import { checkBackup, isSafeMediaName, mediaRefs, rowsForTable, type BackupFile, type Row } from '@/lib/backup';
import { listLocalMedia } from '@/lib/media';
import { secureDelete, secureGet, secureSet } from '@/lib/secureStore';
import { contentHash, decideSync, hashInput, decodeSnapshot, encodeSnapshot, SYNC_KEYS, SYNC_LOCAL_SETTINGS, syncTables } from '@/lib/sync';

/**
 * Telefon ↔ web eşitlemesi. Sunucuda uygulama verisinin tek bir anlık görüntüsü durur (sürüm numaralı).
 * - Bu cihazda değişiklik varsa ve sunucu aynı sürümdeyse gönderilir.
 * - Sunucuda daha yeni sürüm varsa ve bu cihazda gönderilmemiş değişiklik yoksa alınır (uygulama yeniden açılır).
 * - İkisinde de değişiklik varsa kullanıcıya hangisinin kalacağı sorulur.
 * Görseller: web'de zaten sunucuda; telefon eksikleri yükler ve indirir.
 * Web'de oturum çerezi, telefonda eşleştirme koduyla alınan cihaz belirteci kullanılır.
 */

const WEB = Platform.OS === 'web';
const TOKEN_KEY = 'sync_device_token';
const MEDIA_DIR = 'media';

export interface SyncTarget {
  base: string;
  token: string | null;
}

export async function getTarget(db: SQLiteDatabase): Promise<SyncTarget | null> {
  if (WEB) return { base: '', token: null };
  const base = await getSetting(db, SYNC_KEYS.url).catch(() => null);
  const token = await secureGet(TOKEN_KEY).catch(() => null);
  const t = base && token ? { base, token } : null;
  setRemoteMediaTarget(t);
  return t;
}

export class SyncError extends Error {}

async function call(t: SyncTarget, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (t.token) headers.set('Authorization', `Bearer ${t.token}`);
  let res: Response;
  try {
    res = await fetch(t.base + path, { ...init, headers });
  } catch {
    throw new SyncError('Sunucuya ulaşılamadı. İnternet bağlantısını kontrol edin.');
  }
  if (res.status === 401) throw new SyncError(WEB ? 'Oturum kapanmış. Sayfayı yenileyip yeniden giriş yapın.' : 'Bu telefonun web bağlantısı kaldırılmış. Ayarlar > Web ve eşitleme bölümünden yeniden bağlayın.');
  return res;
}

/* ---------- Eşleştirme (telefon) ---------- */

export function normalizeServerUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

export async function pairPhone(db: SQLiteDatabase, serverUrl: string, code: string): Promise<void> {
  const base = normalizeServerUrl(serverUrl);
  if (!base) throw new SyncError('Adres geçersiz. Web adresini (https://…) yazın.');
  let res: Response;
  try {
    res = await fetch(`${base}/auth/pair/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  } catch {
    throw new SyncError('Sunucuya ulaşılamadı. Adresi ve internet bağlantısını kontrol edin.');
  }
  const j = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !j.token) throw new SyncError(j.error ?? 'Eşleştirme yapılamadı.');
  await secureSet(TOKEN_KEY, j.token);
  await setSetting(db, SYNC_KEYS.url, base);
  // İlk eşitlemede bu telefonun durumu "sürüm 0, değişmiş" sayılır: sunucu boşsa gönderilir, doluysa sorulur.
  await setSetting(db, SYNC_KEYS.version, '0');
  await setSetting(db, SYNC_KEYS.hash, '');
}

export async function unpairPhone(db: SQLiteDatabase): Promise<void> {
  await secureDelete(TOKEN_KEY).catch(() => {});
  await setSetting(db, SYNC_KEYS.url, '');
  await setSetting(db, SYNC_KEYS.version, '0');
  await setSetting(db, SYNC_KEYS.hash, '');
}

/* ---------- Anlık görüntü ---------- */

async function localState(db: SQLiteDatabase): Promise<{ backup: BackupFile; bytes: Uint8Array; hash: string; version: number; lastHash: string }> {
  const snap = await snapshot(db);
  const backup: BackupFile = { ...snap, tables: syncTables(snap.tables) };
  const hash = contentHash(hashInput(backup.tables));
  const version = Number((await getSetting(db, SYNC_KEYS.version).catch(() => null)) ?? 0) || 0;
  const lastHash = (await getSetting(db, SYNC_KEYS.hash).catch(() => null)) ?? '';
  return { backup, bytes: encodeSnapshot(backup), hash, version, lastHash };
}

async function schemaVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** Sunucudaki anlık görüntüyü bu cihaza uygular (cihaza özel ayarlar korunur). */
async function applySnapshot(db: SQLiteDatabase, backup: BackupFile, version: number): Promise<void> {
  const keep = await db.getAllAsync<Row>(`SELECT * FROM app_settings WHERE key IN (${SYNC_LOCAL_SETTINGS.map(() => '?').join(', ')})`, SYNC_LOCAL_SETTINGS);
  const names = (await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")).map((r) => r.name);
  const plan: { table: string; cols: string[]; values: (string | number | null)[][] }[] = [];
  for (const t of names) {
    const rows = backup.tables[t];
    if (!rows) continue;
    const cols = (await db.getAllAsync<{ name: string }>(`PRAGMA table_info("${t}")`)).map((r) => r.name);
    const filtered = t === 'app_settings' ? rows.filter((r) => !SYNC_LOCAL_SETTINGS.includes(String(r.key))) : rows;
    plan.push({ table: t, ...rowsForTable(filtered, cols, t) });
  }
  await exclusiveTx(db, async (txn) => {
    for (const p of [...plan].reverse()) await txn.runAsync(`DELETE FROM "${p.table}"`);
    for (const p of plan) {
      if (p.cols.length === 0) continue;
      const sql = `INSERT OR REPLACE INTO "${p.table}" (${p.cols.map((c) => `"${c}"`).join(', ')}) VALUES (${p.cols.map(() => '?').join(', ')})`;
      for (const v of p.values) await txn.runAsync(sql, v);
    }
    for (const r of keep) await txn.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [r.key, r.value]);
  });
  // Uygulandıktan sonraki özet: bu cihaz artık "değişmemiş" sayılır.
  const after = await localState(db);
  await setSetting(db, SYNC_KEYS.version, String(version));
  await setSetting(db, SYNC_KEYS.hash, after.hash);
  await setSetting(db, SYNC_KEYS.at, new Date().toISOString());
}

/* ---------- Görseller (telefon) ---------- */

async function serverMediaNames(t: SyncTarget): Promise<Set<string>> {
  const res = await call(t, '/api/media');
  if (!res.ok) throw new SyncError('Sunucudaki görseller okunamadı.');
  return new Set(((await res.json()) as { files: { name: string }[] }).files.map((f) => f.name));
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', gif: 'image/gif' };

async function pushMedia(t: SyncTarget, tables: Record<string, Row[]>): Promise<number> {
  if (WEB) return 0;
  const server = await serverMediaNames(t);
  let n = 0;
  for (const name of mediaRefs(tables, listLocalMedia())) {
    if (server.has(name) || !isSafeMediaName(name)) continue;
    const bytes = await new File(Paths.document, MEDIA_DIR, name).bytes();
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    const res = await call(t, `/api/media/${encodeURIComponent(name)}`, { method: 'PUT', headers: { 'Content-Type': MIME[ext] ?? 'application/octet-stream' }, body: bytes as unknown as BodyInit });
    if (!res.ok) throw new SyncError(`Görsel sunucuya yüklenemedi: ${name}`);
    n++;
  }
  return n;
}

async function pullMedia(t: SyncTarget, tables: Record<string, Row[]>): Promise<number> {
  if (WEB) return 0;
  const server = await serverMediaNames(t);
  const local = new Set(listLocalMedia());
  let n = 0;
  for (const name of mediaRefs(tables, [...server])) {
    if (local.has(name) || !isSafeMediaName(name)) continue;
    const dest = new File(Paths.document, MEDIA_DIR, name);
    await File.downloadFileAsync(`${t.base}/api/media/${encodeURIComponent(name)}`, dest, { headers: { Authorization: `Bearer ${t.token}` }, idempotent: true });
    n++;
  }
  return n;
}

/* ---------- Ana işlem ---------- */

export type SyncOutcome =
  | { kind: 'off' }
  | { kind: 'none' }
  | { kind: 'pushed'; version: number }
  | { kind: 'pulled'; version: number }
  | { kind: 'conflict'; serverVersion: number; device: string | null };

export async function serverInfo(t: SyncTarget): Promise<{ version: number; device: string | null; updatedAt: number | null }> {
  const res = await call(t, '/api/sync/meta');
  if (!res.ok) throw new SyncError('Eşitleme durumu okunamadı.');
  return (await res.json()) as { version: number; device: string | null; updatedAt: number | null };
}

async function push(db: SQLiteDatabase, t: SyncTarget, st: Awaited<ReturnType<typeof localState>>): Promise<SyncOutcome> {
  await pushMedia(t, st.backup.tables);
  const res = await call(t, '/api/sync', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Base-Version': String(st.version), 'X-Device': WEB ? 'Web' : 'Telefon' },
    body: st.bytes as unknown as BodyInit,
  });
  if (res.status === 409) {
    const j = (await res.json().catch(() => ({}))) as { version?: number; device?: string | null };
    return { kind: 'conflict', serverVersion: j.version ?? st.version + 1, device: j.device ?? null };
  }
  if (!res.ok) throw new SyncError('Veriler sunucuya kaydedilemedi.');
  const j = (await res.json()) as { version: number };
  await setSetting(db, SYNC_KEYS.version, String(j.version));
  await setSetting(db, SYNC_KEYS.hash, st.hash);
  await setSetting(db, SYNC_KEYS.at, new Date().toISOString());
  return { kind: 'pushed', version: j.version };
}

async function pull(db: SQLiteDatabase, t: SyncTarget): Promise<SyncOutcome> {
  const res = await call(t, '/api/sync');
  if (!res.ok) throw new SyncError('Sunucudaki veriler alınamadı.');
  const version = Number(res.headers.get('X-Sync-Version') ?? 0);
  const parsed = decodeSnapshot(new Uint8Array(await res.arrayBuffer()));
  const check = checkBackup(parsed, await schemaVersion(db));
  if (!check.ok) throw new SyncError(check.error.includes('yeni') ? 'Diğer cihazdaki uygulama daha yeni. Bu cihazdaki uygulamayı güncelleyin.' : check.error);
  await pullMedia(t, check.backup.tables);
  await applySnapshot(db, check.backup, version);
  return { kind: 'pulled', version };
}

/** `fresh`: bu cihazda kurulum yapılmamış (yerel veri önemsiz): sunucuda veri varsa sormadan alınır. */
export async function runSync(db: SQLiteDatabase, opts: { allowPull: boolean; fresh?: boolean }): Promise<SyncOutcome> {
  const t = await getTarget(db);
  if (!t) return { kind: 'off' };
  const info = await serverInfo(t);
  const st = await localState(db);
  const dirty = opts.fresh ? false : st.hash !== st.lastHash;
  const action = decideSync({ localVersion: st.version, serverVersion: info.version, dirty });
  if (action === 'push') {
    if (opts.fresh) return { kind: 'none' };
    return push(db, t, st);
  }
  if (action === 'pull') return opts.allowPull ? pull(db, t) : { kind: 'none' };
  if (action === 'conflict') return { kind: 'conflict', serverVersion: info.version, device: info.device };
  return { kind: 'none' };
}

/** Çakışmada kullanıcının seçimi. */
export async function resolveConflict(db: SQLiteDatabase, keep: 'server' | 'local'): Promise<SyncOutcome> {
  const t = await getTarget(db);
  if (!t) return { kind: 'off' };
  if (keep === 'server') return pull(db, t);
  const info = await serverInfo(t);
  await setSetting(db, SYNC_KEYS.version, String(info.version));
  return push(db, t, await localState(db));
}

export async function lastSyncAt(db: SQLiteDatabase): Promise<string | null> {
  return getSetting(db, SYNC_KEYS.at).catch(() => null);
}
