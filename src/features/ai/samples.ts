import type { SQLiteDatabase } from 'expo-sqlite';
import { getCustomDays, getDisabledDayIds } from '@/db/calendarRepository';
import { getProfile } from '@/db/repositories';
import { allDefinitions } from '@/features/calendar/definitions';
import { buildImageBriefRequest, buildPostTextRequest, fallbackBrief, parseImageBrief, type DayContext } from '@/lib/ai/prompts';
import { formatRange, todayIso, upcomingOccurrences } from '@/lib/calendar/engine';
import { generateImage, generateText } from './aiService';

/** Deneme için en yakın açık özel gün; yoksa genel bir konu. */
export async function sampleDay(db: SQLiteDatabase): Promise<DayContext> {
  const [disabled, custom, profile] = await Promise.all([getDisabledDayIds(db), getCustomDays(db), getProfile(db).catch(() => null)]);
  const list = upcomingOccurrences(allDefinitions(custom), { from: todayIso(), days: 60, disabled });
  const o = list[0];
  const agencyName = profile?.title || undefined;
  if (!o) return { name: 'Sigorta bilinci', dateText: 'genel paylaşım', agencyName };
  return {
    name: o.name,
    dateText: formatRange(o.start, o.end),
    description: o.description,
    solemn: o.tone === 'solemn',
    agencyName,
  };
}

export function sampleText(db: SQLiteDatabase, day: DayContext, only?: string) {
  return generateText(db, buildPostTextRequest(day), { only });
}

/** Önce metin hizmetinden görsel tarifi istenir; alınamazsa hazır tarif kullanılır. */
export async function sampleImage(db: SQLiteDatabase, day: DayContext, only?: string) {
  const brief = await generateText(db, { ...buildImageBriefRequest(day), json: true });
  const parsed = brief.ok ? parseImageBrief(brief.value.text) : null;
  const b = parsed ?? fallbackBrief(day);
  return generateImage(db, { prompt: b.imagePrompt, stockQuery: b.stockQuery }, { only });
}
