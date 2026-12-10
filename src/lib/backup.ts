import { isSecretsBox, type SecretsBox } from './secretsBox';
/**
 * Yedek dosyası biçimi (saf mantık; dosya ve veri tabanı işleri features/backup içinde).
 *
 * Yedeğe girenler: veri tabanındaki tüm tablolar (acentenin kurumsal bilgileri, ayarlar, içerikler)
 * ve isteğe bağlı olarak medya klasöründeki dosyalar. Yapay zekâ / stok sitesi anahtarları ve
 * Facebook sayfa anahtarı iPhone'un güvenli deposunda durur ve yedeğe ASLA girmez.
 * Uygulamada müşteri kişisel verisi tutulmadığı için yedekte de yoktur.
 */

export const BACKUP_APP = 'agently-yedek';
/** 1: tek JSON dosyası (görseller base64), 2: ZIP (agently-yedek.json + media/ klasörü). İkisi de geri yüklenebilir. */
export const BACKUP_FORMAT = 2;

export type Row = Record<string, string | number | null>;

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: number;
  /** Yedeği alan uygulamanın veri tabanı sürümü (PRAGMA user_version). */
  schema: number;
  createdAt: string;
  tables: Record<string, Row[]>;
  /** Dosya adı → base64 içerik. */
  media: Record<string, string>;
  /** Parolayla şifrelenmiş anahtarlar ve bağlantılar (isteğe bağlı). */
  secrets?: SecretsBox;
}

/** Cihaza bağlı olduğu için geri yüklenmeyen ayarlar (yeni telefonda yeniden kurulur). */
export const DEVICE_SETTINGS = ['social_meta', 'gallery_backfill_v1'];

/** Medya klasöründeki dosyalardan veri tabanında (JSON içindekiler dâhil) adı geçenler; artık kullanılmayanlar yedeğe girmez. */
export function mediaRefs(tables: Record<string, Row[]>, available: string[]): string[] {
  const parts: string[] = [];
  for (const rows of Object.values(tables)) for (const row of rows) for (const v of Object.values(row)) if (typeof v === 'string') parts.push(v);
  const blob = parts.join('\n');
  return available.filter((name) => name.length > 3 && blob.includes(name)).sort();
}

/**
 * Telefonda duran ama hiçbir kayda bağlı olmayan görsel ve videolar (eski/silinmiş içeriklerden kalanlar).
 * Küçük resimler (thumb-), logo ve şablon dosyaları hariç.
 */
export function orphanMedia(available: string[], referenced: string[]): string[] {
  const used = new Set(referenced);
  return available.filter((n) => !used.has(n) && isSafeMediaName(n) && /\.(jpe?g|png|webp|heic|mp4|mov)$/i.test(n) && !/^(thumb|galthumb|logo|sablon)-/i.test(n)).sort();
}

/**
 * Yedekte sıkıştırılabilecek görsel mi? Fotoğraf ve üretilen görseller JPEG olarak küçültülür.
 * Logo ve kullanıcı şablonları (saydam arka planı bozulmasın diye) ve videolar olduğu gibi kalır.
 */
export function isCompressibleImage(name: string): boolean {
  return /\.(jpe?g|png|webp|heic)$/i.test(name) && !/^(logo|sablon)-/i.test(name);
}

/** Yedekteki görsellerin en uzun kenarı (paylaşım için 1080 px yeterli; albüm fotoğrafları için pay bırakıldı). */
export const BACKUP_IMAGE_MAX = 2048;
export const BACKUP_IMAGE_QUALITY = 0.75;

export function backupFileName(date: Date, ext: 'zip' | 'json' = 'zip'): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `agently-yedek-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.${ext}`;
}

/** Yedekten geri yüklenebilecek güvenli medya dosya adı. */
export function isSafeMediaName(name: string): boolean {
  return /^[\w.-]+$/.test(name) && !name.startsWith('.');
}

export type BackupCheck = { ok: true; backup: BackupFile } | { ok: false; error: string };

/** Seçilen dosyanın geçerli bir yedek olup olmadığını denetler. */
export function checkBackup(parsed: unknown, currentSchema: number): BackupCheck {
  const b = parsed as Partial<BackupFile> | null;
  if (!b || typeof b !== 'object' || b.app !== BACKUP_APP) return { ok: false, error: 'Bu dosya bir Agently yedeği değil.' };
  if (typeof b.format !== 'number' || b.format > BACKUP_FORMAT) return { ok: false, error: 'Bu yedek uygulamanın daha yeni bir sürümüyle alınmış. Önce uygulamayı güncelleyin.' };
  if (typeof b.schema !== 'number' || b.schema > currentSchema) return { ok: false, error: 'Bu yedek uygulamanın daha yeni bir sürümüyle alınmış. Önce uygulamayı güncelleyin.' };
  if (!b.tables || typeof b.tables !== 'object') return { ok: false, error: 'Yedek dosyası bozuk: tablolar okunamadı.' };
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(name) || !Array.isArray(rows)) return { ok: false, error: 'Yedek dosyası bozuk.' };
  }
  const media = b.media && typeof b.media === 'object' ? b.media : {};
  for (const name of Object.keys(media)) {
    if (!isSafeMediaName(name)) return { ok: false, error: 'Yedek dosyası bozuk: geçersiz dosya adı.' };
  }
  const secrets = isSecretsBox(b.secrets) ? b.secrets : undefined;
  return { ok: true, backup: { ...(b as BackupFile), media, secrets } };
}

/** Geri yüklenecek satırları mevcut tablonun sütunlarına göre süzer (eski yedeklerde olmayan sütunlar varsayılanını alır). */
export function rowsForTable(rows: Row[], columns: string[], table: string): { cols: string[]; values: (string | number | null)[][] } {
  let filtered = rows;
  if (table === 'app_settings') filtered = rows.filter((r) => !DEVICE_SETTINGS.includes(String(r.key)));
  const set = new Set(columns);
  const cols = [...new Set(filtered.flatMap((r) => Object.keys(r)))].filter((c) => set.has(c));
  const values = filtered.map((r) => cols.map((c) => (r[c] === undefined ? null : r[c])));
  return { cols, values };
}

export interface BackupSummary {
  posts: number;
  products: number;
  albums: number;
  photos: number;
  media: number;
}

/** `mediaCount`: ZIP yedeklerde görseller ayrı dosyalardadır, sayısı dışarıdan verilir. */
export function summarize(b: BackupFile, mediaCount?: number): BackupSummary {
  const n = (t: string) => b.tables[t]?.length ?? 0;
  return { posts: n('posts'), products: n('user_products'), albums: n('albums'), photos: n('album_photos'), media: mediaCount ?? Object.keys(b.media).length };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`;
}

/** Son yedekten bu yana geçen gün; hiç yedek yoksa null. */
export function daysSince(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}
