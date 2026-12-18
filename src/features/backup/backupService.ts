import { applyDeviceSecrets, sealDeviceSecrets } from './secretsBackup';
import type { SecretsPayload } from '@/lib/secretsBox';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { getSecret } from '@/lib/secrets';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { insertGalleryItem } from '@/db/galleryRepository';
import { DEVICE_SETTINGS, orphanMedia, BACKUP_APP, BACKUP_FORMAT, BACKUP_IMAGE_MAX, BACKUP_IMAGE_QUALITY, backupFileName, isCompressibleImage, checkBackup, isSafeMediaName, mediaRefs, rowsForTable, summarize, type BackupFile, type BackupSummary, type Row } from '@/lib/backup';
import * as Sharing from 'expo-sharing';
import { isZip, readBackupZip, writeBackupZip } from '@/lib/backupZip';
import { exclusiveTx } from '@/db/tx';
import { SYNC_LOCAL_SETTINGS } from '@/lib/sync';

const MEDIA_DIR = 'media';
const LAST_KEY = 'backup_last';
/**
 * Bu cihazın eşitleme durumu (sürüm, özet, sunucu adresi, sunucuya gönderilenlerin özeti) yedekten alınmaz.
 * Alınsaydı eski bir yedek "değişmemiş" sayılır ve ilk eşitlemede sunucudaki veriyle sessizce ezilirdi.
 */
const KEEP_LOCAL = SYNC_LOCAL_SETTINGS.filter((k) => !DEVICE_SETTINGS.includes(k) && k !== LAST_KEY);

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
  /** Hiçbir kayda bağlı olmadığı için yedeğe girmeyen görsel/video sayısı ve boyutu. */
  orphanCount: number;
  orphanBytes: number;
}

/** Yedek alınmadan önce: medya dosyalarının sayısı ve toplam boyutu. */
export async function previewBackup(db: SQLiteDatabase): Promise<BackupPreview> {
  const all = mediaFiles();
  const names = mediaRefs(await dumpTables(db), all);
  const size = (list: string[]) => list.reduce((sum, n) => sum + (new File(Paths.document, MEDIA_DIR, n).size ?? 0), 0);
  const orphans = orphanMedia(all, names);
  return { mediaCount: names.length, mediaBytes: size(names), orphanCount: orphans.length, orphanBytes: size(orphans) };
}

/**
 * Kayda bağlı olmayan eski görselleri Galeri'ye ekler: uygulamada görünür, yedeğe ve eşitlemeye girer.
 * Eklenen sayıyı döndürür.
 */
export async function adoptOrphanMedia(db: SQLiteDatabase): Promise<number> {
  const all = mediaFiles();
  const orphans = orphanMedia(all, mediaRefs(await dumpTables(db), all));
  let added = 0;
  for (const name of orphans) {
    const id = await insertGalleryItem(db, {
      fileName: name,
      kind: /\.(mp4|mov)$/i.test(name) ? 'video' : 'image',
      origin: /^(gecmis|album|ext|disaridan|yuklenen|gal-up)/i.test(name) ? 'uploaded' : 'generated',
      topic: 'Eski görsel (geri getirildi)',
      ref: `eski:${name}`,
    });
    if (id !== null) added++;
  }
  return added;
}

/** Önbellekte kalan eski yedek dosyaları silinir (her biri yüzlerce MB olabilir). */
function clearOldBackups() {
  try {
    for (const x of new Directory(Paths.cache).list()) if (x instanceof File && x.name.startsWith('agently-yedek-')) x.delete();
  } catch {
    // Silinemeyen dosya sorun değil.
  }
}

/**
 * Yedeğe yazılacak dosya içeriği. Görseller JPEG olarak küçültülür (en uzun kenar 2048 px, kalite %75);
 * küçültülen hâli daha büyük çıkarsa ya da okunamazsa özgün dosya yazılır. Telefondaki dosyalara dokunulmaz.
 */
async function backupBytes(name: string, compress: boolean): Promise<Uint8Array> {
  const original = new File(Paths.document, MEDIA_DIR, name);
  if (!compress || !isCompressibleImage(name)) return original.bytes();
  let tmp: File | null = null;
  try {
    const ctx = ImageManipulator.manipulate(original.uri, { maxWidth: BACKUP_IMAGE_MAX, maxHeight: BACKUP_IMAGE_MAX });
    const ref = await ctx.renderAsync();
    const res = await ref.saveAsync({ format: SaveFormat.JPEG, compress: BACKUP_IMAGE_QUALITY });
    tmp = new File(res.uri);
    const size = original.size ?? 0;
    if (size > 0 && (tmp.size ?? size) >= size) return original.bytes();
    return await tmp.bytes();
  } catch {
    return original.bytes();
  } finally {
    try {
      if (tmp?.exists) tmp.delete();
    } catch {
      // Geçici dosya önbellekte kalabilir.
    }
  }
}

export type BackupResult =
  | { status: 'saved'; folder: string; fileName: string }
  | { status: 'shared'; fileName: string }
  | { status: 'cancelled' };

const isCancel = (e: unknown) => /cancel/i.test(e instanceof Error ? e.message : String(e));

/** Seçilen klasörde aynı adlı yedek varsa üzerine yazılmaz; saat eklenir. */
function freeTarget(dir: Directory, name: string, now: Date): File {
  const first = new File(dir, name);
  if (!first.exists) return first;
  const p = (n: number) => String(n).padStart(2, '0');
  const stamped = name.replace(/\.zip$/, `-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.zip`);
  return new File(dir, stamped);
}

/**
 * Önce kaydedilecek klasör seçtirilir (Dosyalar penceresi; iCloud Drive seçilebilir), sonra yedek (ZIP) hazırlanıp
 * doğrudan oraya kaydedilir. Paylaşım menüsü açılmaz. Görseller dosya dosya, parça parça yazılır.
 */
export async function createBackup(
  db: SQLiteDatabase,
  opts: { includeMedia: boolean; compress?: boolean; password?: string; onProgress?: (done: number, total: number) => void; onFolder?: () => void },
): Promise<BackupResult> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (isCancel(e)) return { status: 'cancelled' };
    throw e;
  }
  if (!dir) return { status: 'cancelled' };
  opts.onFolder?.();
  const tables = await dumpTables(db);
  const now = new Date();
  const secrets = opts.password ? await sealDeviceSecrets(db, opts.password) : null;
  const json = JSON.stringify({ ...(await snapshot(db, tables, now)), ...(secrets ? { secrets } : {}) });
  const names = opts.includeMedia ? mediaRefs(tables, mediaFiles()) : [];
  clearOldBackups();
  const file = new File(Paths.cache, backupFileName(now));
  file.create();
  const handle = file.open(FileMode.WriteOnly);
  try {
    await writeBackupZip(
      json,
      names.map((name) => ({ name, read: () => backupBytes(name, opts.compress !== false) })),
      (chunk) => handle.writeBytes(chunk),
      opts.onProgress,
    );
  } catch (e) {
    handle.close();
    file.delete();
    throw e;
  }
  handle.close();
  const target = freeTarget(dir, file.name, now);
  let saved: BackupResult;
  try {
    try {
      await file.copy(target);
      saved = { status: 'saved', folder: decodeURIComponent(dir.name || ''), fileName: target.name };
    } catch (e) {
      // Seçilen klasöre yazılamazsa (iCloud klasör izni vb.) iPhone'un paylaşım menüsü açılır: "Dosyalara Kaydet".
      if (!(await Sharing.isAvailableAsync())) throw e;
      await Sharing.shareAsync(file.uri, { mimeType: 'application/zip', UTI: 'public.zip-archive', dialogTitle: 'Yedeği kaydet' });
      saved = { status: 'shared', fileName: file.name };
    }
  } finally {
    // Önbellekteki kopya yüzlerce MB olabilir; kaydedildikten (ya da hata verdikten) sonra silinir.
    try {
      file.delete();
    } catch {
      // Silinemezse bir sonraki yedekte temizlenir.
    }
  }
  await setSetting(db, LAST_KEY, now.toISOString());
  return saved;
}

export async function lastBackupAt(db: SQLiteDatabase): Promise<string | null> {
  return getSetting(db, LAST_KEY).catch(() => null);
}

export type PickedBackup =
  | { status: 'ok'; backup: BackupFile; summary: BackupSummary; source: File; zip: boolean }
  | { status: 'cancelled' }
  | { status: 'error'; error: string };

const NOT_BACKUP = 'Dosya okunamadı. Agently yedek dosyasını (agently-yedek-….zip ya da .json) seçin.';

/** Dosyalar'dan yedek seçtirir ve denetler (henüz hiçbir şey değiştirilmez; ZIP'teki görseller bu aşamada okunmaz). */
export async function pickBackup(db: SQLiteDatabase): Promise<PickedBackup> {
  const res = await File.pickFileAsync({ mimeTypes: ['application/zip', 'public.zip-archive', 'application/json', 'public.json', 'public.data', '*/*'] });
  if (res.canceled || !res.result) return { status: 'cancelled' };
  const source = res.result;
  let parsed: unknown;
  let zip = false;
  let mediaCount: number | undefined;
  try {
    const handle = source.open(FileMode.ReadOnly);
    try {
      zip = isZip(handle.readBytesSync(4));
      if (zip) {
        handle.offset = 0;
        const r = await readBackupZip((n) => handle.readBytes(n), { wantMedia: false });
        if (!r.json) return { status: 'error', error: NOT_BACKUP };
        parsed = JSON.parse(r.json);
        mediaCount = r.mediaNames.filter(isSafeMediaName).length;
      }
    } finally {
      handle.close();
    }
    if (!zip) parsed = JSON.parse(await source.text());
  } catch {
    return { status: 'error', error: NOT_BACKUP };
  }
  const check = checkBackup(parsed, await schemaVersion(db));
  if (!check.ok) return { status: 'error', error: check.error };
  return { status: 'ok', backup: check.backup, summary: summarize(check.backup, mediaCount), source, zip };
}

/** Yedeği geri yükler: bu telefondaki uygulama verisi yedektekiyle değiştirilir. */
export async function restoreBackup(
  db: SQLiteDatabase,
  picked: { backup: BackupFile; source?: File; zip?: boolean },
  onProgress?: (done: number) => void,
  secrets?: SecretsPayload | null,
): Promise<void> {
  const { backup } = picked;
  const tables = await tableNames(db);
  const plan: { table: string; cols: string[]; values: (string | number | null)[][] }[] = [];
  for (const t of tables) {
    const rows = backup.tables[t];
    if (!rows) continue; // Eski yedekte olmayan tablo olduğu gibi kalır.
    const own = t === 'app_settings' ? rows.filter((r) => !KEEP_LOCAL.includes(String(r.key))) : rows;
    plan.push({ table: t, ...rowsForTable(own, await columnsOf(db, t), t) });
  }
  const localRows = await db.getAllAsync<Row>(`SELECT key, value FROM app_settings WHERE key IN (${KEEP_LOCAL.map(() => '?').join(', ')})`, KEEP_LOCAL);
  // Facebook bağlantısı cihaza bağlıdır; sayfa anahtarı bu telefonda yoksa bağlantı ayarı korunur ya da boş kalır.
  const keepMeta = (await getSecret('meta_page_token').catch(() => null)) ? await getSetting(db, 'social_meta').catch(() => null) : null;

  await exclusiveTx(db, async (txn) => {
    for (const p of [...plan].reverse()) await txn.runAsync(`DELETE FROM "${p.table}"`);
    for (const p of plan) {
      if (p.cols.length === 0) continue;
      const sql = `INSERT OR REPLACE INTO "${p.table}" (${p.cols.map((c) => `"${c}"`).join(', ')}) VALUES (${p.cols.map(() => '?').join(', ')})`;
      for (const v of p.values) await txn.runAsync(sql, v);
    }
    for (const r of localRows) await txn.runAsync('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [r.key, r.value]);
  });

  const dir = new Directory(Paths.document, MEDIA_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  let written = 0;
  const put = async (name: string, data: Uint8Array | string) => {
    if (!isSafeMediaName(name)) return;
    const f = new File(dir, name);
    if (f.exists) return;
    f.create();
    if (typeof data === 'string') await f.write(data, { encoding: 'base64' });
    else await f.write(data);
    onProgress?.(++written);
  };
  if (picked.zip && picked.source) {
    const handle = picked.source.open(FileMode.ReadOnly);
    try {
      await readBackupZip((n) => handle.readBytes(n), { wantMedia: true, onMedia: put });
    } finally {
      handle.close();
    }
  } else {
    for (const [name, data] of Object.entries(backup.media)) await put(name, data);
  }
  if (secrets) await applyDeviceSecrets(db, secrets);
  else if (keepMeta) await setSetting(db, 'social_meta', keepMeta);
  await setSetting(db, LAST_KEY, backup.createdAt);
}
