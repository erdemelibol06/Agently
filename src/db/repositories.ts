import type { SQLiteDatabase } from 'expo-sqlite';

/* ---------- Tipler ---------- */

export type FontStyle = 'modern' | 'klasik' | 'guclu';

export interface Profile {
  title: string;
  phone: string;
  address: string;
  website: string;
  logoFile: string | null;
  primaryColor: string;
  secondaryColor: string;
  fontStyle: FontStyle;
}

export interface Branch {
  id?: number;
  name: string;
  phone: string;
  address: string;
}

export type SocialPlatform = 'instagram' | 'facebook' | 'x' | 'tiktok' | 'linkedin' | 'youtube' | 'other';

export interface SocialAccount {
  id?: number;
  platform: SocialPlatform;
  label: string;
  value: string;
}

export interface Album {
  id: number;
  name: string;
  photoCount: number;
  coverFile: string | null;
}

export interface AlbumPhoto {
  id: number;
  albumId: number;
  fileName: string;
}

/* ---------- Uygulama ayarları ---------- */

export async function getSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

export const SETTINGS = {
  setupCompleted: 'setup_completed',
  setupStep: 'setup_step',
  aiUseFreeModels: 'ai_use_free_models',
} as const;

/* ---------- Profil ---------- */

interface ProfileRow {
  title: string;
  phone: string;
  address: string;
  website: string;
  logo_file: string | null;
  primary_color: string;
  secondary_color: string;
  font_style: string;
}

export async function getProfile(db: SQLiteDatabase): Promise<Profile> {
  const r = await db.getFirstAsync<ProfileRow>('SELECT * FROM profile WHERE id = 1');
  if (!r) throw new Error('Profil kaydı bulunamadı');
  return {
    title: r.title,
    phone: r.phone,
    address: r.address,
    website: r.website,
    logoFile: r.logo_file,
    primaryColor: r.primary_color,
    secondaryColor: r.secondary_color,
    fontStyle: (['modern', 'klasik', 'guclu'].includes(r.font_style) ? r.font_style : 'modern') as FontStyle,
  };
}

export async function updateProfile(db: SQLiteDatabase, patch: Partial<Profile>): Promise<void> {
  const map: Record<keyof Profile, string> = {
    title: 'title',
    phone: 'phone',
    address: 'address',
    website: 'website',
    logoFile: 'logo_file',
    primaryColor: 'primary_color',
    secondaryColor: 'secondary_color',
    fontStyle: 'font_style',
  };
  const keys = (Object.keys(patch) as (keyof Profile)[]).filter((k) => k in map);
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${map[k]} = ?`).join(', ');
  const values = keys.map((k) => patch[k] ?? null);
  await db.runAsync(`UPDATE profile SET ${sets}, updated_at = datetime('now') WHERE id = 1`, ...values);
}

/* ---------- Şubeler ---------- */

export async function getBranches(db: SQLiteDatabase): Promise<Branch[]> {
  return db.getAllAsync<Branch>('SELECT id, name, phone, address FROM branches ORDER BY sort, id');
}

/** Şube listesini tek seferde kaydeder (eskiler silinip yenileri yazılır). */
export async function replaceBranches(db: SQLiteDatabase, branches: Branch[]): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM branches');
    for (const [i, b] of branches.entries()) {
      await txn.runAsync('INSERT INTO branches (name, phone, address, sort) VALUES (?, ?, ?, ?)', b.name, b.phone, b.address, i);
    }
  });
}

/* ---------- Sosyal hesaplar ---------- */

export async function getSocialAccounts(db: SQLiteDatabase): Promise<SocialAccount[]> {
  return db.getAllAsync<SocialAccount>('SELECT id, platform, label, value FROM social_accounts ORDER BY sort, id');
}

export async function replaceSocialAccounts(db: SQLiteDatabase, accounts: SocialAccount[]): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM social_accounts');
    for (const [i, a] of accounts.entries()) {
      await txn.runAsync(
        'INSERT INTO social_accounts (platform, label, value, sort) VALUES (?, ?, ?, ?)',
        a.platform,
        a.label,
        a.value,
        i,
      );
    }
  });
}

/* ---------- Albümler ---------- */

export async function getAlbums(db: SQLiteDatabase): Promise<Album[]> {
  return db.getAllAsync<Album>(`
    SELECT a.id, a.name,
      (SELECT COUNT(*) FROM album_photos p WHERE p.album_id = a.id) AS photoCount,
      (SELECT p.file_name FROM album_photos p WHERE p.album_id = a.id ORDER BY p.id DESC LIMIT 1) AS coverFile
    FROM albums a ORDER BY a.id
  `);
}

export async function createAlbum(db: SQLiteDatabase, name: string): Promise<number> {
  const r = await db.runAsync('INSERT INTO albums (name) VALUES (?)', name);
  return r.lastInsertRowId;
}

export async function renameAlbum(db: SQLiteDatabase, id: number, name: string): Promise<void> {
  await db.runAsync('UPDATE albums SET name = ? WHERE id = ?', name, id);
}

/** Albümü siler; silinmesi gereken fotoğraf dosya adlarını döndürür. */
export async function deleteAlbum(db: SQLiteDatabase, id: number): Promise<string[]> {
  const files = await db.getAllAsync<{ file_name: string }>('SELECT file_name FROM album_photos WHERE album_id = ?', id);
  await db.runAsync('DELETE FROM albums WHERE id = ?', id);
  return files.map((f) => f.file_name);
}

export async function getAlbumPhotos(db: SQLiteDatabase, albumId: number): Promise<AlbumPhoto[]> {
  return db.getAllAsync<AlbumPhoto>(
    'SELECT id, album_id AS albumId, file_name AS fileName FROM album_photos WHERE album_id = ? ORDER BY id DESC',
    albumId,
  );
}

export async function addAlbumPhotos(db: SQLiteDatabase, albumId: number, fileNames: string[]): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const f of fileNames) {
      await txn.runAsync('INSERT INTO album_photos (album_id, file_name) VALUES (?, ?)', albumId, f);
    }
  });
}

export async function deleteAlbumPhoto(db: SQLiteDatabase, photoId: number): Promise<string | null> {
  const row = await db.getFirstAsync<{ file_name: string }>('SELECT file_name FROM album_photos WHERE id = ?', photoId);
  await db.runAsync('DELETE FROM album_photos WHERE id = ?', photoId);
  return row?.file_name ?? null;
}
