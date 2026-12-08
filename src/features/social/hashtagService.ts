import type { SQLiteDatabase } from 'expo-sqlite';
import { addCustomDay } from '@/db/calendarRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { CUSTOM_PREFIX } from '@/features/calendar/definitions';
import { HOOK_FORMULAS } from '@/lib/ai/hooks';
import { todayIso } from '@/lib/calendar/engine';
import {
  canQueryTag,
  HASHTAG_CACHE_HOURS,
  isPermissionError,
  nextFreeAt,
  normalizeTag,
  parseTagUsage,
  parseTopMedia,
  patternNote,
  rankSectorPosts,
  recordTag,
  remainingTags,
  type SectorPost,
} from '@/lib/social/hashtagSearch';
import { getMetaConfig, graphRead } from './metaService';

const USAGE_KEY = 'ig_tag_usage';
const CACHE_KEY = 'ig_tag_cache';

export interface SectorResult {
  posts: SectorPost[];
  /** Sorgulanan etiketler. */
  tags: string[];
  notes: string[];
  remaining: number;
  at: string;
  /** Meta izni (Instagram Public Content Access) eksikse. */
  needsPermission?: boolean;
}

/** Son sonuç (önbellek); yoksa null. */
export async function getSectorCache(db: SQLiteDatabase): Promise<SectorResult | null> {
  try {
    const raw = await getSetting(db, CACHE_KEY);
    return raw ? (JSON.parse(raw) as SectorResult) : null;
  } catch {
    return null;
  }
}

/**
 * Instagram'da etiketlerde öne çıkan gönderiler (ig_hashtag_search + top_media). Haftalık 30 farklı etiket sınırı
 * uygulamada sayılır; sınırı aşacak etiket sorgulanmaz. Aynı etiketler 6 saat içinde yeniden sorgulanmaz (önbellek).
 */
export async function searchSector(db: SQLiteDatabase, rawTags: string[], force = false): Promise<{ ok: true; result: SectorResult } | { ok: false; message: string; needsPermission?: boolean }> {
  const cfg = await getMetaConfig(db);
  if (!cfg?.igId) return { ok: false, message: 'Instagram işletme hesabı bağlı değil. Ayarlar > Sosyal medya hesapları bölümünden Facebook Sayfanızı ve Instagram hesabınızı bağlayın.' };
  const tags = [...new Set(rawTags.map(normalizeTag).filter((t) => t.length > 1))];
  const cache = await getSectorCache(db);
  if (!force && cache && tags.every((t) => cache.tags.includes(t)) && Date.now() - Date.parse(cache.at) < HASHTAG_CACHE_HOURS * 3600_000) return { ok: true, result: cache };

  let usage = parseTagUsage(await getSetting(db, USAGE_KEY));
  const notes: string[] = [];
  const posts: SectorPost[] = [];
  const done: string[] = [];
  for (const tag of tags) {
    if (!canQueryTag(usage, tag)) {
      const at = nextFreeAt(usage);
      notes.push(`#${tag} sorgulanmadı: Instagram 7 günde en fazla 30 farklı etiket aramaya izin veriyor${at ? `; yeni hak ${at.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}` : ''}.`);
      continue;
    }
    try {
      const s = await graphRead('ig_hashtag_search', { user_id: cfg.igId, q: tag });
      // Meta, bulunamasa da aranan etiketi haftalık sınırdan sayar.
      usage = recordTag(usage, tag);
      await setSetting(db, USAGE_KEY, JSON.stringify(usage));
      const id = (s?.data as { id?: string }[] | undefined)?.[0]?.id;
      if (!id) {
        notes.push(`#${tag} Instagram'da bulunamadı.`);
        continue;
      }
      const m = await graphRead(`${id}/top_media`, { user_id: cfg.igId, fields: 'id,caption,media_type,like_count,comments_count,permalink,timestamp', limit: '25' });
      posts.push(...parseTopMedia(m, tag));
      done.push(tag);
    } catch (e) {
      const message = (e as Error).message;
      if (isPermissionError(message)) {
        return {
          ok: false,
          needsPermission: true,
          message: `Meta, hashtag araması için "Instagram Public Content Access" özelliğini ve instagram_basic iznini istiyor; bu, Meta uygulama incelemesi (App Review) gerektirir. Ayrıntı: ${message}`,
        };
      }
      notes.push(`#${tag}: ${message}`);
    }
  }
  if (done.length === 0 && notes.length > 0 && posts.length === 0) return { ok: false, message: notes.join(' ') };
  const result: SectorResult = { posts: rankSectorPosts(posts), tags: done, notes, remaining: remainingTags(usage), at: new Date().toISOString() };
  // Yalnızca ilk cümle, sayılar ve bağlantı saklanır (başkasının tam metni ve kullanıcı adı yok).
  await setSetting(db, CACHE_KEY, JSON.stringify(result));
  return { ok: true, result };
}

export async function tagsLeft(db: SQLiteDatabase): Promise<number> {
  return remainingTags(parseTagUsage(await getSetting(db, USAGE_KEY)));
}

/** "Bu kalıpla bizimkini yaz": bugüne içerik açılır, metin bu kancanın biçimiyle (kopyalamadan) yazılır. */
export async function prepareFromPattern(db: SQLiteDatabase, p: SectorPost, topic: string): Promise<{ dayId: string; start: string }> {
  const date = todayIso();
  const how = HOOK_FORMULAS.find((f) => f.id === p.formula)?.how ?? '';
  const id = await addCustomDay(db, { name: topic.trim() || `#${p.tag}`, date, yearly: false, note: patternNote(p, how) });
  return { dayId: `${CUSTOM_PREFIX}${id}`, start: date };
}
