import type { SQLiteDatabase } from 'expo-sqlite';
import { getCustomDays, getDisabledDayIds } from '@/db/calendarRepository';
import { getProfile } from '@/db/repositories';
import { allDefinitions } from '@/features/calendar/definitions';
import {
  briefFromVisual,
  buildImageBriefRequest,
  buildPostTextRequest,
  fallbackBrief,
  parseImageBrief,
  stockAvoidTerms,
  type DayContext,
  type ImageBrief,
} from '@/lib/ai/prompts';
import { formatRange, todayIso, upcomingOccurrences, type Occurrence } from '@/lib/calendar/engine';
import { generateImage, generateText } from './aiService';

/** Deneme için en yakın açık özel gün; yoksa genel bir konu. */
export async function sampleDay(db: SQLiteDatabase): Promise<DayContext> {
  const [disabled, custom, profile] = await Promise.all([getDisabledDayIds(db), getCustomDays(db), getProfile(db).catch(() => null)]);
  const list = upcomingOccurrences(allDefinitions(custom), { from: todayIso(), days: 60, disabled });
  const o = list[0];
  const agencyName = profile?.title || undefined;
  if (!o) return { name: 'Sigorta bilinci', dateText: 'genel paylaşım', agencyName, category: 'sigorta' };
  return dayContextOf(o, agencyName);
}

export function dayContextOf(o: Occurrence, agencyName?: string): DayContext {
  return {
    name: o.name,
    dateText: formatRange(o.start, o.end),
    description: o.description,
    solemn: o.tone === 'solemn',
    category: o.category,
    visual: o.visual,
    agencyName,
  };
}

export function sampleText(db: SQLiteDatabase, day: DayContext, only?: string) {
  return generateText(db, buildPostTextRequest(day), { only });
}

/**
 * Görsel tarifi: listedeki günlerde elle yazılmış sahne kullanılır (yapay zekâya sorulmaz, konu kayamaz).
 * Acenteye özel günlerde metin hizmetinden tarif istenir; tarif konuya aykırıysa güvenli genel sahneye dönülür.
 */
export async function prepareImageBrief(db: SQLiteDatabase, day: DayContext, variant = 0): Promise<ImageBrief> {
  const direct = briefFromVisual(day, variant);
  if (direct) return direct;
  const r = await generateText(db, buildImageBriefRequest(day));
  return (r.ok ? parseImageBrief(r.value.text, day, variant) : null) ?? fallbackBrief(day, variant);
}

export async function sampleImage(db: SQLiteDatabase, day: DayContext, only?: string, variant = 0) {
  const b = await prepareImageBrief(db, day, variant);
  return generateImage(db, { prompt: b.imagePrompt, stockQuery: b.stockQuery, avoid: stockAvoidTerms(day) }, { only });
}
