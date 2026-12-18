import type { SQLiteDatabase } from 'expo-sqlite';
import { getPosts, type Post } from '@/db/contentRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { fromLocalStamp } from '@/lib/schedule';
import { isStale, parseFbFields, parseIgFields, parseInsight, templateWeights, type PostStat, type StatRow } from '@/lib/social/stats';
import { getMetaConfig, graphRead } from './metaService';

const WEIGHTS_KEY = 'template_weights';
const SMART_KEY = 'template_smart';
/** Son kaç günün paylaşımları ölçülür. */
export const STATS_DAYS = 90;

interface StatDbRow {
  post_id: number;
  fb_reactions: number | null;
  fb_comments: number | null;
  fb_shares: number | null;
  fb_reach: number | null;
  ig_likes: number | null;
  ig_comments: number | null;
  ig_reach: number | null;
  fetched_at: string;
}

const toStat = (r: StatDbRow): PostStat => ({
  fbReactions: r.fb_reactions,
  fbComments: r.fb_comments,
  fbShares: r.fb_shares,
  fbReach: r.fb_reach,
  igLikes: r.ig_likes,
  igComments: r.ig_comments,
  igReach: r.ig_reach,
  fetchedAt: r.fetched_at,
});

/** Yayınlanmış (Facebook'ta zamanı gelmiş ya da Instagram'da yayınlanmış) paylaşımlar. */
function measurable(p: Post, now: Date, since: number): boolean {
  const at = fromLocalStamp(p.scheduledAt).getTime();
  if (Number.isNaN(at) || at < since) return false;
  const fb = !!p.fbPostId && (p.fbStatus === 'published' || (p.fbStatus === 'scheduled' && at <= now.getTime()));
  const ig = !!p.igMediaId && p.igStatus === 'published';
  return fb || ig;
}

export async function loadStatRows(db: SQLiteDatabase): Promise<StatRow[]> {
  const [posts, stats] = await Promise.all([getPosts(db), db.getAllAsync<StatDbRow>('SELECT * FROM post_stats')]);
  const byId = new Map(stats.map((s) => [s.post_id, toStat(s)] as const));
  return posts
    .filter((p) => byId.has(p.id))
    .map((p) => ({ postId: p.id, name: p.name, template: p.template, category: p.category, scheduledAt: p.scheduledAt, stat: byId.get(p.id)!, media: { fileName: p.fileName, kind: p.kind, thumbFile: p.thumbFile } }));
}

export interface RefreshResult {
  updated: number;
  failed: number;
  /** Erişim sayıları okunamadıysa (izin eksik). */
  reachMissing: boolean;
  connected: boolean;
}

async function safe<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch {
    return null;
  }
}

/** Facebook ve Instagram'dan beğeni, yorum, paylaşım ve (izin varsa) erişim sayılarını çeker. */
export async function refreshStats(db: SQLiteDatabase, opts: { force?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<RefreshResult> {
  const cfg = await getMetaConfig(db);
  if (!cfg) return { updated: 0, failed: 0, reachMissing: false, connected: false };
  const now = new Date();
  const since = now.getTime() - STATS_DAYS * 86_400_000;
  const existing = new Map((await db.getAllAsync<StatDbRow>('SELECT * FROM post_stats')).map((s) => [s.post_id, toStat(s)] as const));
  const todo = (await getPosts(db)).filter((p) => measurable(p, now, since) && (opts.force || isStale(existing.get(p.id) ?? null, fromLocalStamp(p.scheduledAt).toISOString(), now)));
  let updated = 0;
  let failed = 0;
  let reachMissing = false;
  for (let i = 0; i < todo.length; i++) {
    const p = todo[i];
    opts.onProgress?.(i, todo.length);
    const s: PostStat = { fbReactions: null, fbComments: null, fbShares: null, fbReach: null, igLikes: null, igComments: null, igReach: null, fetchedAt: now.toISOString() };
    let ok = false;
    if (p.fbPostId && p.fbStatus !== 'error') {
      const base = 'reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
      // Videolarda "shares" alanı yok; önce paylaşımla, olmazsa onsuz istenir.
      const j = (await safe(() => graphRead(p.fbPostId!, { fields: `${base},shares` }))) ?? (await safe(() => graphRead(p.fbPostId!, { fields: base })));
      if (j) {
        const f = parseFbFields(j);
        s.fbReactions = f.reactions;
        s.fbComments = f.comments;
        s.fbShares = f.shares;
        ok = true;
        const r = await safe(() => graphRead(`${p.fbPostId}/insights`, { metric: 'post_impressions_unique' }));
        s.fbReach = r ? parseInsight(r, 'post_impressions_unique') : null;
        // Meta "impressions" metriklerini Kasım 2025'te kaldırdı; yerine "views" metriği (tekil görüntüleyen) denenir.
        if (s.fbReach === null) {
          const v = await safe(() => graphRead(`${p.fbPostId}/insights`, { metric: 'post_total_media_view_unique' }));
          s.fbReach = v ? parseInsight(v, 'post_total_media_view_unique') : null;
        }
        if (s.fbReach === null) reachMissing = true;
      }
    }
    if (p.igMediaId && p.igStatus === 'published') {
      const j = await safe(() => graphRead(p.igMediaId!, { fields: 'like_count,comments_count' }));
      if (j) {
        const f = parseIgFields(j);
        s.igLikes = f.likes;
        s.igComments = f.comments;
        ok = true;
        const r = await safe(() => graphRead(`${p.igMediaId}/insights`, { metric: 'reach' }));
        s.igReach = r ? parseInsight(r, 'reach') : null;
        if (s.igReach === null) reachMissing = true;
      }
    }
    if (!ok) {
      failed++;
      continue;
    }
    await db.runAsync(
      `INSERT OR REPLACE INTO post_stats (post_id, fb_reactions, fb_comments, fb_shares, fb_reach, ig_likes, ig_comments, ig_reach, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id,
      s.fbReactions,
      s.fbComments,
      s.fbShares,
      s.fbReach,
      s.igLikes,
      s.igComments,
      s.igReach,
      s.fetchedAt,
    );
    updated++;
  }
  opts.onProgress?.(todo.length, todo.length);
  await updateTemplateWeights(db);
  return { updated, failed, reachMissing, connected: true };
}

/* ---------- Başarılı şablonları daha sık kullan ---------- */

export async function getSmartTemplates(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, SMART_KEY).catch(() => null)) !== 'off';
}

export async function setSmartTemplates(db: SQLiteDatabase, on: boolean): Promise<void> {
  await setSetting(db, SMART_KEY, on ? 'on' : 'off');
}

async function updateTemplateWeights(db: SQLiteDatabase): Promise<void> {
  await setSetting(db, WEIGHTS_KEY, JSON.stringify(templateWeights(await loadStatRows(db))));
}

/** Şablon seçiminde kullanılacak ağırlıklar (ayar kapalıysa ya da veri azsa boş). */
export async function loadTemplateWeights(db: SQLiteDatabase): Promise<Record<string, number>> {
  if (!(await getSmartTemplates(db))) return {};
  try {
    const v = JSON.parse((await getSetting(db, WEIGHTS_KEY)) ?? '{}') as unknown;
    if (!v || typeof v !== 'object') return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number'));
  } catch {
    return {};
  }
}
