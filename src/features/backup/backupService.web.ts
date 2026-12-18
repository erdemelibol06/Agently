import { applyDeviceSecrets, sealDeviceSecrets } from './secretsBackup';
import type { SecretsPayload } from '@/lib/secretsBox';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { exclusiveTx } from '@/db/tx';
import { SYNC_LOCAL_SETTINGS } from '@/lib/sync';
import { getSecret } from '@/lib/secrets';
import { DEVICE_SETTINGS, BACKUP_APP, BACKUP_FORMAT, backupFileName, checkBackup, isSafeMediaName, mediaRefs, rowsForTable, summarize, type BackupFile, type BackupSummary, type Row } from '@/lib/backup';
import { isZip, readBackupZip, writeBackupZip } from '@/lib/backupZip';
import { mediaUri } from '@/lib/media';
import { serverFetch } from '@/lib/web/server';

/**
 * Web sürümü yedekleme: telefonda alınan yedek (ZIP) bilgisayardan seçilip geri yüklenebilir
 * (telefondaki verileri web'e taşımanın yolu); web'deki veriler de ZIP olarak bilgisayara indirilebilir.
 * Görseller sunucuya yüklenir.
 */
const LAST_KEY = 'backup_last';
/**
 * Bu cihazın eşitleme durumu (sürüm, özet, sunucu adresi, sunucuya gönderilenlerin özeti) yedekten alınmaz.
 * Alınsaydı eski bir yedek "değişmemiş" sayılır ve ilk eşitlemede sunucudaki veriyle sessizce ezilirdi.
 */
const KEEP_LOCAL = SYNC_LOCAL_SETTINGS.filter((k) => !DEVICE_SETTINGS.includes(k) && k !== LAST_KEY);

async function tableNames(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid");
  return rows.map((r) => r.name);
}

async function columnsOf(db: SQLiteDatabase, table: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(`PRAGMA table_info("${table}")`);
  return rows.map((r) => r.name);
}

async function schemaVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

async function serverMedia(): Promise<Map<string, number>> {
  const res = await serverFetch('/api/media');
  if (!res.ok) return new Map();
  const list = ((await res.json()) as { files: { name: string; size: number }[] }).files;
  return new Map(list.map((f) => [f.name, f.size]));
}

async function dumpTables(db: SQLiteDatabase): Promise<Record<string, Row[]>> {
  const tables: Record<string, Row[]> = {};
  for (const t of await tableNames(db)) tables[t] = await db.getAllAsync<Row>(`SELECT * FROM "${t}"`);
  return tables;
}

export async function snapshot(db: SQLiteDatabase, tables?: Record<string, Row[]>, now = new Date()): Promise<BackupFile> {
  return { app: BACKUP_APP, format: BACKUP_FORMAT, schema: await schemaVersion(db), createdAt: now.toISOString(), tables: tables ?? (await dumpTables(db)), media: {} };
}

export interface BackupPreview {
  mediaCount: number;
  mediaBytes: number;
  orphanCount: number;
  orphanBytes: number;
}

export async function previewBackup(db: SQLiteDatabase): Promise<BackupPreview> {
  const files = await serverMedia();
  const names = mediaRefs(await dumpTables(db), [...files.keys()]);
  return { mediaCount: names.length, mediaBytes: names.reduce((s, n) => s + (files.get(n) ?? 0), 0), orphanCount: 0, orphanBytes: 0 };
}

/** Web'de kayda bağlı olmayan dosya tutulmaz (yalnızca telefonda anlamlı). */
export async function adoptOrphanMedia(_db: SQLiteDatabase): Promise<number> {
  return 0;
}

export type BackupResult = { status: 'saved'; folder: string; fileName: string } | { status: 'cancelled' };

/** Web: yedek ZIP olarak bilgisayarın İndirilenler klasörüne indirilir. */
export async function createBackup(
  db: SQLiteDatabase,
  opts: { includeMedia: boolean; compress?: boolean; password?: string; onProgress?: (done: number, total: number) => void; onFolder?: () => void },
): Promise<BackupResult> {
  opts.onFolder?.();
  const tables = await dumpTables(db);
  const now = new Date();
  const secrets = opts.password ? await sealDeviceSecrets(db, opts.password) : null;
  const json = JSON.stringify({ ...(await snapshot(db, tables, now)), ...(secrets ? { secrets } : {}) });
  const names = opts.includeMedia ? mediaRefs(tables, [...(await serverMedia()).keys()]) : [];
  const chunks: Uint8Array[] = [];
  await writeBackupZip(
    json,
    names.map((name) => ({ name, read: async () => new Uint8Array(await (await fetch(mediaUri(name))).arrayBuffer()) })),
    async (c) => {
      chunks.push(c.slice());
    },
    opts.onProgress,
  );
  const fileName = backupFileName(now);
  const url = URL.createObjectURL(new Blob(chunks as BlobPart[], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  await setSetting(db, LAST_KEY, now.toISOString());
  return { status: 'saved', folder: 'İndirilenler', fileName };
}

/** Bu tarayıcıda alınan son yedek; yoksa sunucudaki son yedek (web'de veriler zaten sunucuda yedeklenir). */
export async function lastBackupAt(db: SQLiteDatabase): Promise<string | null> {
  const local = await getSetting(db, LAST_KEY).catch(() => null);
  if (local) return local;
  try {
    const res = await serverFetch('/api/backups');
    if (!res.ok) return null;
    const j = (await res.json()) as { backups?: { at: number }[] };
    const at = j.backups?.[0]?.at;
    return at ? new Date(at).toISOString() : null;
  } catch {
    return null;
  }
}

export type PickedBackup =
  | { status: 'ok'; backup: BackupFile; summary: BackupSummary; source: Blob; zip: boolean }
  | { status: 'cancelled' }
  | { status: 'error'; error: string };

const NOT_BACKUP = 'Dosya okunamadı. Agently yedek dosyasını (agently-yedek-….zip ya da .json) seçin.';

function chooseFile(): Promise<globalThis.File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,.json,application/zip,application/json';
    input.style.display = 'none';
    let settled = false;
    const done = (f: globalThis.File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(f);
    };
    input.onchange = () => done(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => done(null));
    document.body.appendChild(input);
    input.click();
  });
}

/** Blob'u baştan sona parça parça okuyan okuyucu (büyük ZIP'ler belleğe tek seferde alınmaz). */
function reader(blob: Blob): (n: number) => Promise<Uint8Array> {
  let off = 0;
  return async (n: number) => {
    const part = new Uint8Array(await blob.slice(off, off + n).arrayBuffer());
    off += part.length;
    return part;
  };
}

export async function pickBackup(db: SQLiteDatabase): Promise<PickedBackup> {
  const source = await chooseFile();
  if (!source) return { status: 'cancelled' };
  let parsed: unknown;
  let zip = false;
  let mediaCount: number | undefined;
  try {
    zip = isZip(new Uint8Array(await source.slice(0, 4).arrayBuffer()));
    if (zip) {
      const r = await readBackupZip(reader(source), { wantMedia: false });
      if (!r.json) return { status: 'error', error: NOT_BACKUP };
      parsed = JSON.parse(r.json);
      mediaCount = r.mediaNames.filter(isSafeMediaName).length;
    } else {
      parsed = JSON.parse(await source.text());
    }
  } catch {
    return { status: 'error', error: NOT_BACKUP };
  }
  const check = checkBackup(parsed, await schemaVersion(db));
  if (!check.ok) return { status: 'error', error: check.error };
  return { status: 'ok', backup: check.backup, summary: summarize(check.backup, mediaCount), source, zip };
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4' };

export async function restoreBackup(
  db: SQLiteDatabase,
  picked: { backup: BackupFile; source?: unknown; zip?: boolean },
  onProgress?: (done: number) => void,
  secrets?: SecretsPayload | null,
): Promise<void> {
  const { backup } = picked;
  const tables = await tableNames(db);
  const plan: { table: string; cols: string[]; values: (string | number | null)[][] }[] = [];
  for (const t of tables) {
    const rows = backup.tables[t];
    if (!rows) continue;
    const own = t === 'app_settings' ? rows.filter((r) => !KEEP_LOCAL.includes(String(r.key))) : rows;
    plan.push({ table: t, ...rowsForTable(own, await columnsOf(db, t), t) });
  }
  const localRows = await db.getAllAsync<Row>(`SELECT key, value FROM app_settings WHERE key IN (${KEEP_LOCAL.map(() => '?').join(', ')})`, KEEP_LOCAL);
  const keepMeta = (await getSecret('meta_page_token').catch(() => null)) ? await getSetting(db, 'social_meta').catch(() => null) : null;

  // Önce görseller sunucuya yüklenir; yarıda kalırsa veriler değişmemiş olur.
  const existing = await serverMedia();
  let written = 0;
  const put = async (name: string, data: Uint8Array | string) => {
    if (!isSafeMediaName(name) || existing.has(name)) return;
    const bytes = typeof data === 'string' ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : data;
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    const res = await serverFetch(`/api/media/${encodeURIComponent(name)}`, { method: 'PUT', body: new Blob([bytes as BlobPart], { type: MIME[ext] ?? 'application/octet-stream' }) });
    if (!res.ok) throw new Error(`Görsel yüklenemedi: ${name}`);
    existing.set(name, bytes.length);
    onProgress?.(++written);
  };
  if (picked.zip && picked.source instanceof Blob) {
    await readBackupZip(reader(picked.source), { wantMedia: true, onMedia: put });
  } else {
    for (const [name, data] of Object.entries(backup.media)) await put(name, data);
  }

  await exclusiveTx(db, async (txn) => {
    for (const p of [...plan].reverse()) await txn.runAsync(`DELETE FROM "${p.table}"`);
    for (const p of plan) {
      if (p.cols.length === 0) continue;
      const sql = `INSERT OR REPLACE INTO "${p.table}" (${p.cols.map((c) => `"${c}"`).join(', ')}) VALUES (${p.cols.map(() => '?').join(', ')})`;
      for (const v of p.values) await txn.runAsync(sql, v);
    }
    for (const r of localRows) await txn.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [r.key, r.value]);
  });
  if (secrets) await applyDeviceSecrets(db, secrets);
  else if (keepMeta) await setSetting(db, 'social_meta', keepMeta);
  await setSetting(db, LAST_KEY, backup.createdAt);
}
