import type { SQLiteDatabase } from 'expo-sqlite';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { MAX_AGENDA_TAGS, MAX_TOTAL_TAGS, parseTagList, reduceTags, suggestLocalTags } from '@/lib/hashtags';
import { loadHashtagPrefs } from './contentService';

const FLAG = 'hashtags_v5';

/**
 * Bir kez: henüz paylaşılmamış içeriklerdeki ve havuzda onay bekleyen metinlerdeki eski 10–15 etiket 5'e indirilir (genel dolgu etiketleri atılır,
 * konuyla ilgili olanlar kalır); gündem etiketleri 1'e iner. Paylaşılmış içeriklere dokunulmaz.
 */
export async function reduceStoredHashtags(db: SQLiteDatabase): Promise<number> {
  if ((await getSetting(db, FLAG)) === '1') return 0;
  const [prefs, profile] = await Promise.all([loadHashtagPrefs(db), getProfile(db).catch(() => null)]);
  // Ayarlarda konum yoksa (içerik üretiminde olduğu gibi) adresten çıkarılanlar konum sayılır.
  const local = prefs.local.length > 0 ? prefs.local : suggestLocalTags([profile?.address ?? '']);
  const ctx = { fixed: prefs.fixed, local, agencyName: profile?.title };
  const rows = await db.getAllAsync<{ id: number; hashtags: string; agenda_tags: string | null }>("SELECT id, hashtags, agenda_tags FROM posts WHERE status != 'shared'");
  let changed = 0;
  for (const r of rows) {
    const tags = parseTagList(r.hashtags ?? '');
    const agenda = parseTagList(r.agenda_tags ?? '');
    const nextTags = tags.length > MAX_TOTAL_TAGS ? reduceTags(tags, ctx) : tags;
    const nextAgenda = agenda.slice(0, MAX_AGENDA_TAGS);
    if (nextTags.length === tags.length && nextAgenda.length === agenda.length) continue;
    await db.runAsync('UPDATE posts SET hashtags = ?, agenda_tags = ? WHERE id = ?', nextTags.join(' '), nextAgenda.join(' '), r.id);
    changed++;
  }
  // Havuzda onay bekleyen metinler.
  const pool = await db.getAllAsync<{ rid: number; hashtags: string }>('SELECT rowid AS rid, hashtags FROM pool_texts');
  for (const r of pool) {
    const tags = parseTagList(r.hashtags ?? '');
    if (tags.length <= MAX_TOTAL_TAGS) continue;
    await db.runAsync('UPDATE pool_texts SET hashtags = ? WHERE rowid = ?', reduceTags(tags, ctx).join(' '), r.rid);
    changed++;
  }
  await setSetting(db, FLAG, '1');
  return changed;
}
