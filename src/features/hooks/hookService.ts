import type { SQLiteDatabase } from 'expo-sqlite';
import { generateText } from '@/features/ai/aiService';
import { chainFailureText } from '@/features/ai/AttemptList';
import { buildHookRequest, fallbackHooks, parseHooks, rankHooks, type HookMode, type HookTopic, type ScoredHook } from '@/lib/ai/hooks';

/**
 * 3 kanca adayı: yapay zekâ farklı kalıplarla yazar, uygulama puanlar; eksik kalırsa hazır kalıplarla tamamlanır.
 * `notice`: yapay zekâya ulaşılamadıysa nedeni (ekranda gösterilir).
 */
export async function suggestHooks(db: SQLiteDatabase, src: HookTopic, mode: HookMode): Promise<{ hooks: ScoredHook[]; ai: boolean; notice: string | null }> {
  let notice: string | null = null;
  let cands: { formula: string; text: string }[] = [];
  try {
    const r = await generateText(db, buildHookRequest(src, mode));
    if (r.ok) {
      cands = parseHooks(r.value.text);
      if (cands.length === 0) notice = `${r.used.providerName} yanıtı okunamadı; hazır kalıplar gösteriliyor.`;
    } else notice = chainFailureText(r.reason);
  } catch (e) {
    notice = (e as Error).message;
  }
  const ai = rankHooks(cands, mode, src.topic);
  const hooks = ai.length >= 3 ? ai : rankHooks([...cands, ...fallbackHooks(src, mode)], mode, src.topic);
  return { hooks, ai: ai.length > 0, notice };
}
