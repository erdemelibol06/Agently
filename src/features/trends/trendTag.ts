import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { trendHashtag } from '@/lib/hashtags';

/** Gündemden hazırlanan günün gündem etiketi (ör. #GTA6); içerik onaylanınca gündem etiketi olarak eklenir. */
const key = (dayId: string) => `trend_tag:${dayId}`;

export async function rememberTrendTag(db: SQLiteDatabase, dayId: string, title: string): Promise<string | null> {
  const tag = trendHashtag(title);
  if (!tag || findBannedPhrases(tag).length > 0) return null;
  await setSetting(db, key(dayId), tag);
  return tag;
}

export async function trendTagOf(db: SQLiteDatabase, dayId: string): Promise<string | null> {
  return (await getSetting(db, key(dayId)).catch(() => null)) || null;
}
