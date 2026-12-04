import type { SQLiteDatabase } from 'expo-sqlite';
import type { Post } from '@/db/contentRepository';
import { generateText } from '@/features/ai/aiService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatLong } from '@/lib/calendar/engine';
import { MAX_AGENDA_TAGS, parseTagList } from '@/lib/hashtags';

const SEASONS = ['kış', 'kış', 'ilkbahar', 'ilkbahar', 'ilkbahar', 'yaz', 'yaz', 'yaz', 'sonbahar', 'sonbahar', 'sonbahar', 'kış'];

export type AgendaResult = { ok: true; tags: string[] } | { ok: false; message: string };

/**
 * Paylaşım gününe uygun 3–5 gündem/mevsim etiketi önerir. Yapay zekâ güncel haberleri bilemeyeceği için
 * yalnızca tarih, mevsim ve döneme bağlı genel etiketler istenir; kullanıcı onaylamadan eklenmez.
 */
export async function suggestAgendaTags(db: SQLiteDatabase, post: Post): Promise<AgendaResult> {
  const day = post.scheduledAt.slice(0, 10);
  const month = Number(day.slice(5, 7)) - 1;
  const r = await generateText(db, {
    system:
      "Türkiye'deki bir sigorta acentesinin sosyal medya asistanısın. Yalnızca Türkçe hashtag listesi yazarsın; açıklama yazmazsın.",
    user:
      `Paylaşım tarihi: ${formatLong(day)}. Mevsim: ${SEASONS[month]}. Paylaşımın konusu: ${post.name}.\n` +
      `Bu tarihte Türkiye'de Instagram'da yaygın kullanılan ${MAX_AGENDA_TAGS} genel gündem/mevsim etiketi öner: hava, mevsim, hafta sonu, tatil, okul dönemi, yılbaşı gibi. ` +
      'Uydurma haber, siyaset, din tartışması, marka, kişi adı ve satış ifadesi kullanma. Konunun kendisini tekrar etme. Yalnızca etiketleri boşlukla ayırarak yaz.',
    maxTokens: 120,
  });
  if (!r.ok) {
    return {
      ok: false,
      message: r.reason === 'no-provider' ? 'Metin hizmeti ayarlanmamış.' : r.reason === 'all-exhausted' ? 'Metin hizmetlerinin bugünkü kotası doldu.' : 'Metin hizmetlerine ulaşılamadı.',
    };
  }
  const existing = new Set(parseTagList(post.hashtags).map((t) => t.toLocaleLowerCase('tr')));
  const tags = parseTagList(r.value.text.replace(/\n/g, ' '))
    .filter((t) => findBannedPhrases(t.replace(/([a-zçğıöşü])([A-ZÇĞİÖŞÜ])/g, '$1 $2')).length === 0)
    .filter((t) => !existing.has(t.toLocaleLowerCase('tr')))
    .slice(0, MAX_AGENDA_TAGS);
  return tags.length > 0 ? { ok: true, tags } : { ok: false, message: 'Uygun etiket bulunamadı, tekrar deneyin.' };
}
