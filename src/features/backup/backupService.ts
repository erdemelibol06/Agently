import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { getSecret } from '@/lib/secrets';
import { BACKUP_APP, BACKUP_FORMAT, backupFileName, checkBackup, mediaRefs, rowsForTable, summarize, type BackupFile, type BackupSummary, type Row } from '@/lib/backup';

const MEDIA_DIR = 'media';
const LAST_KEY = 'backup_last';

async function tableNames(db: SQLiteDatabase): Promise<string[]> {
  // Oluşturulma sırası: üst tablolar (ör. albums) alt tablolardan (album_photos) önce gelir.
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

function mediaFiles(): string[] {
  const dir = new Directory(Paths.document, MEDIA_DIR);
  if (!dir.exists) return [];
  return dir.list().filter((x): x is File => x instanceof File).map((f) => f.name);
}

async function dumpTables(db: SQLiteDatabase): Promise<Record<string, Row[]>> {
  const tables: Record<string, Row[]> = {};
  for (const t of await tableNames(db)) tables[t] = await db.getAllAsync<Row>(`SELECT * FROM "${t}"`);
  return tables;
}

/** Medyasız yedek (veri tabanının anlık görüntüsü). */
export async function snapshot(db: SQLiteDatabase, tables?: Record<string, Row[]>, now = new Date()): Promise<BackupFile> {
  return { app: BACKUP_APP, format: BACKUP_FORMAT, schema: await schemaVersion(db), createdAt: now.toISOString(), tables: tables ?? (await dumpTables(db)), media: {} };
}

export interface BackupPreview {
  mediaCount: number;
  mediaBytes: number;
}

/** Yedek alınmadan önce: medya dosyalarının sayısı ve toplam boyutu. */
export async function previewBackup(db: SQLiteDatabase): Promise<BackupPreview> {
  const names = mediaRefs(await dumpTables(db), mediaFiles());
  let bytes = 0;
  for (const n of names) bytes += new File(Paths.document, MEDIA_DIR, n).size ?? 0;
  return { mediaCount: names.length, mediaBytes: bytes };
}

/** Yedek dosyasını hazırlar ve paylaşım menüsünü açar ("Dosyalar'a Kaydet" ile iCloud Drive'a kaydedilir). */
export async function createBackup(db: SQLiteDatabase, opts: { includeMedia: boolean }): Promise<'shared' | 'unavailable'> {
  const tables = await dumpTables(db);
  const media: Record<string, string> = {};
  if (opts.includeMedia) {
    for (const name of mediaRefs(tables, mediaFiles())) {
      try {
        media[name] = await new File(Paths.document, MEDIA_DIR, name).base64();
      } catch {
        // Okunamayan dosya atlanır.
      }
    }
  }
  const now = new Date();
  const backup: BackupFile = { ...(await snapshot(db, tables, now)), media };
  const file = new File(Paths.cache, backupFileName(now));
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(backup));
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Agently yedeği' });
  await setSetting(db, LAST_KEY, now.toISOString());
  return 'shared';
}

export async function lastBackupAt(db: SQLiteDatabase): Promise<string | null> {
  return getSetting(db, LAST_KEY).catch(() => null);
}

export type PickedBackup = { status: 'ok'; backup: BackupFile; summary: BackupSummary } | { status: 'cancelled' } | { status: 'error'; error: string };

/** Dosyalar'dan yedek seçtirir ve denetler (henüz hiçbir şey değiştirilmez). */
export async function pickBackup(db: SQLiteDatabase): Promise<PickedBackup> {
  const res = await File.pickFileAsync({ mimeTypes: ['application/json', 'public.json', 'public.data', '*/*'] });
  if (res.canceled || !res.result) return { status: 'cancelled' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(await res.result.text());
  } catch {
    return { status: 'error', error: 'Dosya okunamadı. Agently yedek dosyasını (agently-yedek-….json) seçin.' };
  }
  const check = checkBackup(parsed, await schemaVersion(db));
  if (!check.ok) return { status: 'error', error: check.error };
  return { status: 'ok', backup: check.backup, summary: summarize(check.backup) };
}

/** Yedeği geri yükler: bu telefondaki uygulama verisi yedektekiyle değiştirilir. */
export async function restoreBackup(db: SQLiteDatabase, backup: BackupFile): Promise<void> {
  const tables = await tableNames(db);
  const plan: { table: string; cols: string[]; values: (string | number | null)[][] }[] = [];
  for (const t of tables) {
    const rows = backup.tables[t];
    if (!rows) continue; // Eski yedekte olmayan tablo olduğu gibi kalır.
    plan.push({ table: t, ...rowsForTable(rows, await columnsOf(db, t), t) });
  }
  // Facebook bağlantısı cihaza bağlıdır; sayfa anahtarı bu telefonda yoksa bağlantı ayarı korunur ya da boş kalır.
  const keepMeta = (await getSecret('meta_page_token').catch(() => null)) ? await getSetting(db, 'social_meta').catch(() => null) : null;

  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const p of [...plan].reverse()) await txn.runAsync(`DELETE FROM "${p.table}"`);
    for (const p of plan) {
      if (p.cols.length === 0) continue;
      const sql = `INSERT OR REPLACE INTO "${p.table}" (${p.cols.map((c) => `"${c}"`).join(', ')}) VALUES (${p.cols.map(() => '?').join(', ')})`;
      for (const v of p.values) await txn.runAsync(sql, v);
    }
  });

  if (Object.keys(backup.media).length > 0) {
    const dir = new Directory(Paths.document, MEDIA_DIR);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    for (const [name, data] of Object.entries(backup.media)) {
      const f = new File(dir, name);
      if (f.exists) continue;
      f.create();
      f.write(data, { encoding: 'base64' });
    }
  }
  if (keepMeta) await setSetting(db, 'social_meta', keepMeta);
  await setSetting(db, LAST_KEY, backup.createdAt);
}
