import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { deleteMedia, downloadImage } from '@/lib/media';
import {
  FB_POST_FIELDS,
  IG_MEDIA_FIELDS,
  parseFacebookPosts,
  parseInstagramMedia,
  splitCaption,
  type HistoryPlatform,
  type PastPage,
  type RemotePast,
} from '@/lib/social/history';
import { getMetaConfig, graphRead } from './metaService';

/**
 * Geçmiş paylaşımlar: Meta'dan acentenin kendi Facebook ve Instagram gönderileri alınır, görselleri telefona
 * indirilir (Meta'nın görsel adresleri bir süre sonra geçersizleşir) ve İçerik > Geçmiş paylaşımlar'da gösterilir.
 */

export interface PastPost {
  id: string;
  platform: HistoryPlatform;
  createdAt: string;
  body: string;
  hashtags: string[];
  permalink: string | null;
  isVideo: boolean;
  files: string[];
}

interface Row {
  id: string;
  platform: string;
  created_at: string;
  body: string;
  hashtags: string;
  permalink: string | null;
  is_video: number;
  files: string;
}

const toPast = (r: Row): PastPost => ({
  id: r.id,
  platform: r.platform === 'instagram' ? 'instagram' : 'facebook',
  createdAt: r.created_at,
  body: r.body,
  hashtags: r.hashtags ? r.hashtags.split(' ').filter(Boolean) : [],
  permalink: r.permalink,
  isVideo: r.is_video === 1,
  files: (() => {
    try {
      const v = JSON.parse(r.files);
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  })(),
});

export async function listPastPosts(db: SQLiteDatabase, platform?: HistoryPlatform): Promise<PastPost[]> {
  const rows = platform
    ? await db.getAllAsync<Row>('SELECT * FROM past_posts WHERE platform = ? ORDER BY created_at DESC', platform)
    : await db.getAllAsync<Row>('SELECT * FROM past_posts ORDER BY created_at DESC');
  return rows.map(toPast);
}

export async function getPastPost(db: SQLiteDatabase, id: string): Promise<PastPost | null> {
  const r = await db.getFirstAsync<Row>('SELECT * FROM past_posts WHERE id = ?', id);
  return r ? toPast(r) : null;
}

/** Yalnızca uygulamadan kaldırır (Facebook/Instagram'daki gönderiye dokunmaz). */
export async function removePastPost(db: SQLiteDatabase, id: string): Promise<void> {
  const p = await getPastPost(db, id);
  await db.runAsync('DELETE FROM past_posts WHERE id = ?', id);
  if (p) deleteMedia(p.files);
}

const cursorKey = (p: HistoryPlatform) => `history_after_${p}`;
const doneKey = (p: HistoryPlatform) => `history_end_${p}`;

/** Bir sayfa gönderi (en yeniler ya da `after` imlecinden eskiler). */
async function fetchPage(platform: HistoryPlatform, accountId: string, after: string | null, limit: number): Promise<PastPage | null> {
  const params: Record<string, string> = { fields: platform === 'facebook' ? FB_POST_FIELDS : IG_MEDIA_FIELDS, limit: String(limit) };
  if (after) params.after = after;
  const json = await graphRead(platform === 'facebook' ? `${accountId}/posts` : `${accountId}/media`, params);
  if (!json) return null;
  return platform === 'facebook' ? parseFacebookPosts(json) : parseInstagramMedia(json);
}

/** Gönderiyi kaydeder (görseller indirilir). Zaten varsa false. */
async function store(db: SQLiteDatabase, item: RemotePast): Promise<boolean> {
  const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM past_posts WHERE id = ?', item.id);
  if (exists) return false;
  const files: string[] = [];
  for (const url of item.images) {
    try {
      files.push(await downloadImage(url, 'gecmis'));
    } catch {
      // İndirilemeyen görsel atlanır; metin yine kaydedilir.
    }
  }
  const { body, hashtags } = splitCaption(item.caption);
  await db.runAsync(
    'INSERT OR IGNORE INTO past_posts (id, platform, created_at, body, hashtags, permalink, is_video, files, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    item.id,
    item.platform,
    item.createdAt || new Date().toISOString(),
    body,
    hashtags.join(' '),
    item.permalink,
    item.isVideo ? 1 : 0,
    JSON.stringify(files),
    new Date().toISOString(),
  );
  return true;
}

export interface SyncResult {
  added: number;
  errors: string[];
  /** Daha eski gönderi kalmadı mı (her iki hesapta da)? */
  reachedEnd: boolean;
}

/**
 * `mode`:
 * - "new": en yeni gönderilerden başlar, daha önce alınmış bir gönderiye gelince durur (ilk seferde en fazla 50'şer gönderi).
 * - "older": kaldığı yerden 25'er daha eski gönderi getirir.
 */
export async function syncPastPosts(
  db: SQLiteDatabase,
  mode: 'new' | 'older',
  onProgress?: (added: number) => void,
): Promise<SyncResult> {
  const cfg = await getMetaConfig(db);
  if (!cfg?.pageId) return { added: 0, errors: ['Facebook Sayfası bağlı değil. Ayarlar > Sosyal medya hesapları bölümünden bağlayın.'], reachedEnd: true };
  const accounts: [HistoryPlatform, string][] = [['facebook', cfg.pageId]];
  if (cfg.igId) accounts.push(['instagram', cfg.igId]);

  let added = 0;
  const errors: string[] = [];
  let allDone = true;
  for (const [platform, accountId] of accounts) {
    const label = platform === 'facebook' ? 'Facebook' : 'Instagram';
    try {
      if (mode === 'older') {
        if ((await getSetting(db, doneKey(platform))) === '1') continue;
        const after = await getSetting(db, cursorKey(platform));
        const page = await fetchPage(platform, accountId, after || null, 25);
        if (!page) throw new Error('Bağlantı anahtarı bulunamadı.');
        for (const it of page.items) if (await store(db, it)) onProgress?.(++added);
        await setSetting(db, cursorKey(platform), page.after ?? '');
        await setSetting(db, doneKey(platform), page.after ? '' : '1');
        if (page.after) allDone = false;
      } else {
        const first = !(await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM past_posts WHERE platform = ?', platform))?.n;
        let after: string | null = null;
        for (let pageNo = 0; pageNo < 2; pageNo++) {
          const page = await fetchPage(platform, accountId, after, 25);
          if (!page) throw new Error('Bağlantı anahtarı bulunamadı.');
          let hitKnown = false;
          for (const it of page.items) {
            if (await store(db, it)) onProgress?.(++added);
            else hitKnown = true;
          }
          after = page.after;
          // İlk alımda "daha eskileri getir" buradan devam eder.
          if (first) {
            await setSetting(db, cursorKey(platform), after ?? '');
            await setSetting(db, doneKey(platform), after ? '' : '1');
          }
          if (hitKnown || !after || !first) break;
        }
        if ((await getSetting(db, doneKey(platform))) !== '1') allDone = false;
      }
    } catch (e) {
      errors.push(`${label}: ${(e as Error).message}`);
      allDone = false;
    }
  }
  return { added, errors, reachedEnd: allDone };
}

/** Hiç geçmiş gönderi alınmış mı ve daha eski gönderi kaldı mı? */
export async function historyState(db: SQLiteDatabase): Promise<{ count: number; canLoadOlder: boolean }> {
  const n = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM past_posts'))?.n ?? 0;
  const ends = await Promise.all((['facebook', 'instagram'] as HistoryPlatform[]).map((p) => getSetting(db, doneKey(p))));
  const cfg = await getMetaConfig(db);
  const fbOpen = ends[0] !== '1';
  const igOpen = !!cfg?.igId && ends[1] !== '1';
  return { count: n, canLoadOlder: n > 0 && (fbOpen || igOpen) };
}
