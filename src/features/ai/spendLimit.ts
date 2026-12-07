import type { SQLiteDatabase } from 'expo-sqlite';
import { getSpendRows } from '@/db/aiRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { limitState, monthOf, parseLimit, SPEND_LIMIT_KEY, summarizeSpend, type LimitState } from '@/lib/ai/spend';
import { loadUsdTry } from './fx';

export async function getSpendLimit(db: SQLiteDatabase): Promise<number | null> {
  return parseLimit(await getSetting(db, SPEND_LIMIT_KEY));
}

export async function setSpendLimit(db: SQLiteDatabase, limitTry: number | null): Promise<void> {
  await setSetting(db, SPEND_LIMIT_KEY, limitTry ? String(limitTry) : '');
}

/** Bu ayki harcama sınırın neresinde? Sınır yoksa null. */
export async function spendLimitStatus(db: SQLiteDatabase): Promise<LimitState | null> {
  const limit = await getSpendLimit(db);
  if (limit === null) return null;
  const [rows, fx] = await Promise.all([getSpendRows(db), loadUsdTry(db).catch(() => null)]);
  return limitState(summarizeSpend(rows, monthOf(new Date())).cost, limit, fx?.rate ?? null);
}
