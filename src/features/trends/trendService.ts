import type { SQLiteDatabase } from 'expo-sqlite';
import Constants from 'expo-constants';
import { addCustomDay } from '@/db/calendarRepository';
import { CUSTOM_PREFIX, saveDayScenes } from '@/features/calendar/definitions';
import { generateText } from '@/features/ai/aiService';
import { buildNewsSceneRequest, newsFallbackScenes, parseNewsScenes } from '@/lib/newsVisual';
import { todayIso } from '@/lib/calendar/engine';
import { ensureNotificationPermission, Notifications } from '@/lib/notifications';
import { getSetting, setSetting } from '@/db/repositories';
import { rememberTrendTag } from './trendTag';
import { chainFailureText } from '@/features/ai/AttemptList';
import { angleNote, buildAngleRequest, fallbackAngles, parseAngles, type TrendAngle } from '@/lib/trendAngles';
import {
  BREAKING_HOURS,
  BREAKING_SOURCES,
  classifyTrend,
  dedupeStories,
  newsFeeds,
  parseFeed,
  parseNewsRss,
  parseTrendPrefs,
  parseTrendsRss,
  relevance,
  serializeTrendPrefs,
  topicsOf,
  trendNote,
  TRENDS_URL,
  type Trend,
  type TrendPrefs,
  type TrendTone,
  type TrendTopic,
} from '@/lib/trends';

export type TrendStatus = 'new' | 'dismissed' | 'used';
export interface StoredTrend extends Trend {
  status: TrendStatus;
  firstSeen: string;
  lastSeen: string;
  /** Kullanıcının ilgi alanlarından hangilerine giriyor (şehre göre). */
  topics: TrendTopic[];
  local: boolean;
}

const PREFS_KEY = 'trend_prefs';

export async function getTrendPrefs(db: SQLiteDatabase): Promise<TrendPrefs> {
  return parseTrendPrefs(await getSetting(db, PREFS_KEY));
}

export async function saveTrendPrefs(db: SQLiteDatabase, prefs: TrendPrefs): Promise<void> {
  await setSetting(db, PREFS_KEY, serializeTrendPrefs(prefs));
}

interface Row {
  id: string;
  title: string;
  traffic: number;
  news_title: string;
  news_source: string;
  status: TrendStatus;
  first_seen: string;
  last_seen: string;
  link: string | null;
  published_at: string | null;
  feed: string | null;
}

const toTrend = (r: Row, city: string): StoredTrend => {
  const base = {
  id: r.id,
  title: r.title,
  traffic: r.traffic,
  newsTitle: r.news_title,
  newsSource: r.news_source,
  status: r.status,
  firstSeen: r.first_seen,
  lastSeen: r.last_seen,
  link: r.link ?? undefined,
  publishedAt: r.published_at ?? undefined,
  feed: r.feed ?? undefined,
  ...classifyTrend(r.title, r.news_title),
  };
  const topics = topicsOf(base, city);
  return { ...base, topics, local: topics.includes('sehir') };
};

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/**
 * Google gündem listesini ve ilgi alanlarına göre Google Haberler aramalarını (şehir, şehit, okul/kar tatili, hava)
 * indirip kaydeder; kullanıcının gizlediği/kullandığı konular korunur.
 */
export async function refreshTrends(db: SQLiteDatabase): Promise<{ ok: true; warning?: string } | { ok: false; message: string }> {
  const prefs = await getTrendPrefs(db);
  const feeds = newsFeeds(prefs);
  const jobs: Promise<Trend[]>[] = [fetchText(TRENDS_URL).then(parseTrendsRss)];
  for (const f of feeds) jobs.push(fetchText(f.url).then((xml) => parseNewsRss(xml, f, prefs.city)));
  let breakingNote: string | undefined;
  if (prefs.topics.includes('sondakika')) {
    jobs.push(
      fetchBreaking(prefs.breakingSource).then((r) => {
        breakingNote = r.note;
        return r.items;
      }),
    );
  }
  const results = await Promise.allSettled(jobs);
  const ok = results.filter((r): r is PromiseFulfilledResult<Trend[]> => r.status === 'fulfilled');
  if (ok.length === 0) return { ok: false, message: 'Gündeme ulaşılamadı. İnternet bağlantınızı kontrol edin.' };
  // Aynı olayın farklı sitelerdeki haberleri tek konu olur; Google gündem listesi önce gelir.
  // Son dakika akışı önce gelir ki aynı haber başka kaynaktan da geldiğinde "son dakika" işareti kaybolmasın.
  const all = ok.flatMap((r) => r.value);
  const list = dedupeStories([...all.filter((x) => x.feed === 'sondakika'), ...all.filter((x) => x.feed !== 'sondakika')]);
  const now = new Date().toISOString();
  for (const t of list) {
    await db.runAsync(
      `INSERT INTO trends (id, title, traffic, news_title, news_source, status, first_seen, last_seen, link, published_at, feed) VALUES (?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET traffic = MAX(traffic, excluded.traffic), news_title = excluded.news_title, news_source = excluded.news_source, last_seen = excluded.last_seen,
         link = COALESCE(excluded.link, link), published_at = COALESCE(excluded.published_at, published_at), feed = COALESCE(excluded.feed, feed)`,
      t.id,
      t.title,
      t.traffic,
      t.newsTitle,
      t.newsSource,
      now,
      now,
      t.link ?? null,
      t.publishedAt ?? null,
      t.feed ?? null,
    );
  }
  // Üç günden eski konular silinir.
  await db.runAsync('DELETE FROM trends WHERE last_seen < ?', new Date(Date.now() - 3 * 24 * 3600_000).toISOString());
  const failed = results.length - ok.length;
  const warning = [breakingNote, failed > 0 ? `${failed} kaynağa ulaşılamadı; liste eksik olabilir.` : ''].filter(Boolean).join(' ');
  return { ok: true, warning: warning || undefined };
}

/** Seçilen sitenin son dakika akışı; ulaşılamazsa ya da boşsa Google Haberler'in son dakika araması. */
async function fetchBreaking(source: keyof typeof BREAKING_SOURCES): Promise<{ items: Trend[]; note?: string }> {
  const src = BREAKING_SOURCES[source];
  try {
    const items = parseFeed(await fetchText(src.url), src.name);
    if (items.length > 0 || source === 'google') return { items };
  } catch (e) {
    if (source === 'google') throw e;
  }
  const g = BREAKING_SOURCES.google;
  const items = parseFeed(await fetchText(g.url), g.name);
  return { items, note: `${src.name} son dakika akışına ulaşılamadı; son dakika haberleri ${g.name}'den alındı.` };
}

/** Son dakika bölümündeki haberler (en yeni önce, son BREAKING_HOURS saat). */
export function breakingOf(list: StoredTrend[], now = Date.now()): StoredTrend[] {
  return list
    .filter((t) => t.topics.includes('sondakika') && Date.parse(t.publishedAt ?? t.firstSeen) >= now - BREAKING_HOURS * 3600_000)
    .sort((a, b) => ((a.publishedAt ?? a.firstSeen) < (b.publishedAt ?? b.firstSeen) ? 1 : -1));
}

/**
 * Habere uygun 3 görsel sahnesi: önce yapay zekâ habere özel yazar, olmazsa konu türüne göre hazır sahneler.
 * Sahneler İngilizcedir (görsel modeline gider); yazı, logo, hasar, gerçek kişi içermez.
 */
export async function newsScenes(db: SQLiteDatabase, t: Trend, tone: TrendTone): Promise<{ scenes: string[]; ai: boolean }> {
  const fallback = newsFallbackScenes(t);
  try {
    const r = await generateText(db, buildNewsSceneRequest(t, tone));
    const scenes = r.ok ? parseNewsScenes(r.value.text) : [];
    if (scenes.length > 0) return { scenes: [...scenes, ...fallback].slice(0, 3), ai: true };
  } catch {
    // Hazır sahnelere dönülür.
  }
  return { scenes: fallback, ai: false };
}

/** Kayıtlı konular, ilgi alanlarına göre süzülmüş ve önem sırasına dizilmiş (en son görülenler önce). */
export async function getTrends(db: SQLiteDatabase, prefs?: TrendPrefs): Promise<StoredTrend[]> {
  const p = prefs ?? (await getTrendPrefs(db));
  const rows = await db.getAllAsync<Row>('SELECT * FROM trends ORDER BY last_seen DESC, traffic DESC');
  const latest = rows[0]?.last_seen;
  const list = dedupeStories(rows.map((r) => toTrend(r, p.city))).filter((t) => t.topics.some((x) => p.topics.includes(x)));
  const score = (t: StoredTrend) => relevance(t, p.city) + (t.lastSeen === latest ? 1000 : 0);
  const time = (t: StoredTrend) => t.publishedAt ?? t.firstSeen;
  return list.sort((a, b) => score(b) - score(a) || b.traffic - a.traffic || (time(a) < time(b) ? 1 : -1));
}

export async function setTrendStatus(db: SQLiteDatabase, id: string, status: TrendStatus): Promise<void> {
  await db.runAsync('UPDATE trends SET status = ? WHERE id = ?', status, id);
}

/**
 * Gündem konusundan bugünlük bir özel gün oluşturur; görseller ve metin normal akışla (Havuz) hazırlanır.
 * Döndürülen anahtar Havuz'da o günü açmak ve üretimi öne almak için kullanılır.
 */
export async function prepareFromTrend(db: SQLiteDatabase, t: Trend, headline: string, tone: TrendTone, scenes: string[] = [], angle?: TrendAngle): Promise<{ dayId: string; start: string }> {
  const date = todayIso();
  const note = [trendNote(t, tone), angle ? angleNote(angle) : ''].filter(Boolean).join(' ');
  const id = await addCustomDay(db, { name: headline.trim() || t.title, date, yearly: false, note });
  const dayId = `${CUSTOM_PREFIX}${id}`;
  // Habere özel sahneler günün sahneleri olarak kaydedilir; görseller bu sahnelerle üretilir.
  const clean = scenes.map((x) => x.trim()).filter((x) => x.length >= 12);
  if (clean.length > 0) await saveDayScenes(db, dayId, clean);
  // Konunun kendi etiketi (ör. #GTA6) içerik onaylanınca gündem etiketi olur.
  await rememberTrendTag(db, dayId, t.title).catch(() => null);
  await setTrendStatus(db, t.id, 'used');
  return { dayId, start: date };
}

/** Popüler kültür konusunu sigortaya bağlayan 3 fikir (yapay zekâ; olmazsa hazır fikirler). */
export async function suggestAngles(db: SQLiteDatabase, t: Trend): Promise<{ angles: TrendAngle[]; ai: boolean; notice: string | null }> {
  try {
    const r = await generateText(db, buildAngleRequest(t));
    if (r.ok) {
      const angles = parseAngles(r.value.text);
      if (angles.length >= 2) return { angles: [...angles, ...fallbackAngles(t).filter((f) => !angles.some((a) => a.tone === f.tone))].slice(0, 3), ai: true, notice: null };
      return { angles: fallbackAngles(t), ai: false, notice: `${r.used.providerName} yanıtı okunamadı.` };
    }
    return { angles: fallbackAngles(t), ai: false, notice: chainFailureText(r.reason) };
  } catch (e) {
    return { angles: fallbackAngles(t), ai: false, notice: (e as Error).message };
  }
}

export type PushTokenResult = { ok: true; token: string } | { ok: false; message: string };

/** Bu telefonun Expo bildirim kimliği (GitHub'daki gündem görevine eklenir). */
export async function getPushToken(): Promise<PushTokenResult> {
  if (!(await ensureNotificationPermission())) return { ok: false, message: 'Bildirim izni verilmedi. Ayarlar > Agently > Bildirimler bölümünden açın.' };
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    return {
      ok: false,
      message: 'Uygulama henüz Expo hesabına bağlanmamış. GUNDEM.md dosyasındaki 1. adımı (eas init) yapın, sonra tekrar deneyin.',
    };
  }
  try {
    const r = await Notifications.getExpoPushTokenAsync({ projectId });
    return { ok: true, token: r.data };
  } catch (e) {
    return { ok: false, message: `Kimlik alınamadı: ${e instanceof Error ? e.message : String(e)}` };
  }
}
