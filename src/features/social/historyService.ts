import type { SQLiteDatabase } from 'expo-sqlite';
import { isStoryDay } from '@/lib/weeklyStories';
import { addPost, getPost, getPosts } from '@/db/contentRepository';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { generateText } from '@/features/ai/aiService';
import { loadTextTone } from '@/features/content/contentService';
import { markShared, scheduleReminder } from '@/features/ready/postService';
import { cleanPostText, findBannedPhrases } from '@/lib/ai/prompts';
import { deleteMedia, downloadImage, importFile, mediaUri } from '@/lib/media';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { dedupeFiles } from '@/features/media/dedupeImages';
import { fromLocalStamp, toLocalStamp } from '@/lib/schedule';
import {
  buildRepostTextRequest,
  dayStartUnix,
  instagramCrop,
  pastLocalDay,
  scanPlan,
  upcomingWindows,
  FB_POST_FIELDS,
  IG_MEDIA_FIELDS,
  parseFacebookPosts,
  parseInstagramMedia,
  splitCaption,
  type HistoryPlatform,
  type PastPage,
  type RemotePast,
} from '@/lib/social/history';
import { confirmInstagramMirror, getMetaConfig, graphRead, publishFacebookNow, publishInstagram } from './metaService';
import { publishLinkedIn } from './linkedinService';
import { getLinkedInConnection } from './accountsService';
import { serverMirrorsInstagram } from '@/features/sync/automationService';

/**
 * Geçmiş paylaşımlar: Meta'dan acentenin kendi Facebook ve Instagram gönderileri alınır, görselleri telefona
 * indirilir (Meta'nın görsel adresleri bir süre sonra geçersizleşir) ve İçerik > Geçmiş paylaşımlar'da gösterilir.
 */

export interface PastPost {
  id: string;
  platform: HistoryPlatform;
  createdAt: string;
  body: string;
  hashtags: string[];
  permalink: string | null;
  isVideo: boolean;
  files: string[];
}

interface Row {
  id: string;
  platform: string;
  created_at: string;
  body: string;
  hashtags: string;
  permalink: string | null;
  is_video: number;
  files: string;
}

const toPast = (r: Row): PastPost => ({
  id: r.id,
  platform: r.platform === 'instagram' ? 'instagram' : 'facebook',
  createdAt: r.created_at,
  body: r.body,
  hashtags: r.hashtags ? r.hashtags.split(' ').filter(Boolean) : [],
  permalink: r.permalink,
  isVideo: r.is_video === 1,
  files: (() => {
    try {
      const v = JSON.parse(r.files);
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  })(),
});

export async function listPastPosts(db: SQLiteDatabase, platform?: HistoryPlatform): Promise<PastPost[]> {
  const rows = platform
    ? await db.getAllAsync<Row>('SELECT * FROM past_posts WHERE platform = ? ORDER BY created_at DESC', platform)
    : await db.getAllAsync<Row>('SELECT * FROM past_posts ORDER BY created_at DESC');
  return rows.map(toPast);
}

export async function getPastPost(db: SQLiteDatabase, id: string): Promise<PastPost | null> {
  const r = await db.getFirstAsync<Row>('SELECT * FROM past_posts WHERE id = ?', id);
  return r ? toPast(r) : null;
}

/** Yalnızca uygulamadan kaldırır (Facebook/Instagram'daki gönderiye dokunmaz). */
export async function removePastPost(db: SQLiteDatabase, id: string): Promise<void> {
  const p = await getPastPost(db, id);
  await db.runAsync('DELETE FROM past_posts WHERE id = ?', id);
  if (p) deleteMedia(p.files);
}

const cursorKey = (p: HistoryPlatform) => `history_after_${p}`;
const doneKey = (p: HistoryPlatform) => `history_end_${p}`;

/** Bir sayfa gönderi (en yeniler ya da `after` imlecinden eskiler). */
async function fetchPage(platform: HistoryPlatform, accountId: string, after: string | null, limit: number, extra: Record<string, string> = {}): Promise<PastPage | null> {
  const params: Record<string, string> = { fields: platform === 'facebook' ? FB_POST_FIELDS : IG_MEDIA_FIELDS, limit: String(limit), ...extra };
  if (after) params.after = after;
  const json = await graphRead(platform === 'facebook' ? `${accountId}/posts` : `${accountId}/media`, params);
  if (!json) return null;
  return platform === 'facebook' ? parseFacebookPosts(json) : parseInstagramMedia(json);
}

/** Gönderiyi kaydeder (görseller indirilir). Zaten varsa false. */
async function store(db: SQLiteDatabase, item: RemotePast): Promise<boolean> {
  const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM past_posts WHERE id = ?', item.id);
  if (exists) return false;
  const downloaded: string[] = [];
  for (const url of item.images) {
    try {
      downloaded.push(await downloadImage(url, 'gecmis'));
    } catch {
      // İndirilemeyen görsel atlanır; metin yine kaydedilir.
    }
  }
  // Aynı fotoğrafın farklı adresli kopyaları tek görsel olarak tutulur.
  const { keep: files, dropped } = await dedupeFiles(downloaded);
  deleteMedia(dropped);
  const { body, hashtags } = splitCaption(item.caption);
  await db.runAsync(
    'INSERT OR IGNORE INTO past_posts (id, platform, created_at, body, hashtags, permalink, is_video, files, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    item.id,
    item.platform,
    item.createdAt || new Date().toISOString(),
    body,
    hashtags.join(' '),
    item.permalink,
    item.isVideo ? 1 : 0,
    JSON.stringify(files),
    new Date().toISOString(),
  );
  return true;
}

const FB_DEDUPE_KEY = 'history_fb_dedupe_v1';

/**
 * Onarım (bir kez): eski sürüm tek görselli Facebook gönderilerinde aynı fotoğrafı iki kez indirmişti. Facebook'taki
 * gönderiler yeniden okunur; kayıtlı görsel sayısı gerçek sayıdan fazlaysa fazlası silinir. Bağlantı yoksa sonra yeniden denenir.
 */
export async function repairFacebookDuplicates(db: SQLiteDatabase): Promise<number> {
  if ((await getSetting(db, FB_DEDUPE_KEY)) === '1') return 0;
  const cfg = await getMetaConfig(db);
  if (!cfg?.pageId) return 0;
  const stored = new Map((await listPastPosts(db, 'facebook')).map((p) => [p.id, p]));
  let fixed = 0;
  if (stored.size > 0) {
    let after: string | null = null;
    let seen = 0;
    for (let pageNo = 0; pageNo < 30 && seen < stored.size; pageNo++) {
      const page = await fetchPage('facebook', cfg.pageId, after, 100);
      if (!page) return fixed; // Anahtar yok: bayrak konmaz, sonra yeniden denenir.
      for (const it of page.items) {
        const p = stored.get(it.id);
        if (!p) continue;
        seen++;
        const keep = Math.max(1, it.images.length);
        if (p.files.length > keep) {
          await db.runAsync('UPDATE past_posts SET files = ? WHERE id = ?', JSON.stringify(p.files.slice(0, keep)), p.id);
          deleteMedia(p.files.slice(keep));
          fixed++;
        }
      }
      after = page.after;
      if (!after) break;
    }
  }
  await setSetting(db, FB_DEDUPE_KEY, '1');
  return fixed;
}

export interface SyncResult {
  added: number;
  errors: string[];
  /** Daha eski gönderi kalmadı mı (her iki hesapta da)? */
  reachedEnd: boolean;
}

/**
 * `mode`:
 * - "new": en yeni gönderilerden başlar, daha önce alınmış bir gönderiye gelince durur (ilk seferde en fazla 50'şer gönderi).
 * - "older": kaldığı yerden 25'er daha eski gönderi getirir.
 */
export async function syncPastPosts(db: SQLiteDatabase, mode: 'new' | 'older', onProgress?: (added: number) => void): Promise<SyncResult> {
  const cfg = await getMetaConfig(db);
  if (!cfg?.pageId) return { added: 0, errors: ['Facebook Sayfası bağlı değil. Ayarlar > Sosyal medya hesapları bölümünden bağlayın.'], reachedEnd: true };
  await repairFacebookDuplicates(db).catch(() => {});
  const accounts: [HistoryPlatform, string][] = [['facebook', cfg.pageId]];
  if (cfg.igId) accounts.push(['instagram', cfg.igId]);

  let added = 0;
  const errors: string[] = [];
  let allDone = true;
  for (const [platform, accountId] of accounts) {
    const label = platform === 'facebook' ? 'Facebook' : 'Instagram';
    try {
      if (mode === 'older') {
        if ((await getSetting(db, doneKey(platform))) === '1') continue;
        const after = await getSetting(db, cursorKey(platform));
        const page = await fetchPage(platform, accountId, after || null, 25);
        if (!page) throw new Error('Bağlantı anahtarı bulunamadı.');
        for (const it of page.items) if (await store(db, it)) onProgress?.(++added);
        await setSetting(db, cursorKey(platform), page.after ?? '');
        await setSetting(db, doneKey(platform), page.after ? '' : '1');
        if (page.after) allDone = false;
      } else {
        const first = !(await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM past_posts WHERE platform = ?', platform))?.n;
        let after: string | null = null;
        for (let pageNo = 0; pageNo < 2; pageNo++) {
          const page = await fetchPage(platform, accountId, after, 25);
          if (!page) throw new Error('Bağlantı anahtarı bulunamadı.');
          let hitKnown = false;
          for (const it of page.items) {
            if (await store(db, it)) onProgress?.(++added);
            else hitKnown = true;
          }
          after = page.after;
          // İlk alımda "daha eskileri getir" buradan devam eder.
          if (first) {
            await setSetting(db, cursorKey(platform), after ?? '');
            await setSetting(db, doneKey(platform), after ? '' : '1');
          }
          if (hitKnown || !after || !first) break;
        }
        if ((await getSetting(db, doneKey(platform))) !== '1') allDone = false;
      }
    } catch (e) {
      errors.push(`${label}: ${(e as Error).message}`);
      allDone = false;
    }
  }
  return { added, errors, reachedEnd: allDone };
}

const SCAN_KEY = 'history_scan_v1';
const SCAN_DAY_KEY = 'history_scan_day';
type ScanCoverage = Partial<Record<HistoryPlatform, Record<string, { from: string; to: string }>>>;

/**
 * Geçmiş yılların "önümüzdeki 30 günü"ndeki paylaşımları getirir (ör. bugün 8 Aralık 2026 ise 8 Aralık 2025 – 7 Ocak 2026,
 * aynı dönem 2024, 2023…). Yalnızca o tarih aralığı sorulur (since/until); önceden taranan kısım yeniden sorulmaz.
 * `force` yoksa günde bir kez çalışır. "Daha eski paylaşımları getir" imlecine dokunmaz.
 */
let scanning: Promise<SyncResult & { ran: boolean }> | null = null;

export function scanUpcomingPast(db: SQLiteDatabase, opts: { force?: boolean; today?: string; onProgress?: (added: number) => void } = {}): Promise<SyncResult & { ran: boolean }> {
  // Aynı anda iki ekran isterse (Anasayfa kartı + Geçmiş ekranı) tek tarama yapılır.
  if (scanning) return opts.force ? scanning.then(() => scanUpcomingPast(db, opts)) : scanning;
  scanning = runScan(db, opts).finally(() => {
    scanning = null;
  });
  return scanning;
}

async function runScan(db: SQLiteDatabase, opts: { force?: boolean; today?: string; onProgress?: (added: number) => void }): Promise<SyncResult & { ran: boolean }> {
  const today = opts.today ?? pastLocalDay(new Date().toISOString());
  if (!opts.force && (await getSetting(db, SCAN_DAY_KEY)) === today) return { added: 0, errors: [], reachedEnd: true, ran: false };
  const cfg = await getMetaConfig(db);
  if (!cfg?.pageId) return { added: 0, errors: [], reachedEnd: true, ran: false };
  const accounts: [HistoryPlatform, string][] = [['facebook', cfg.pageId]];
  if (cfg.igId) accounts.push(['instagram', cfg.igId]);
  let coverage: ScanCoverage = {};
  try {
    coverage = JSON.parse((await getSetting(db, SCAN_KEY)) ?? '{}') ?? {};
  } catch {
    coverage = {};
  }
  let added = 0;
  const errors: string[] = [];
  for (const [platform, accountId] of accounts) {
    const label = platform === 'facebook' ? 'Facebook' : 'Instagram';
    const cov = { ...(coverage[platform] ?? {}) };
    try {
      for (const win of upcomingWindows(today)) {
        const plan = scanPlan(win, cov[String(win.year)] ?? null);
        if (plan.fetch) {
          const { from, to } = plan.fetch;
          const extra = { since: String(dayStartUnix(from)), until: String(dayStartUnix(to)) };
          let after: string | null = null;
          for (let pageNo = 0; pageNo < 5; pageNo++) {
            const page = await fetchPage(platform, accountId, after, 50, extra);
            if (!page) throw new Error('Bağlantı anahtarı bulunamadı.');
            let older = false;
            for (const it of page.items) {
              const day = pastLocalDay(it.createdAt);
              // Aralık dışını kaydetmez (sunucu tarih süzgecini uygulamazsa da yanlış gönderi inmez).
              if (day < from) older = true;
              if (day < from || day >= to) continue;
              if (await store(db, it)) opts.onProgress?.(++added);
            }
            after = page.after;
            if (!after || older || page.items.length === 0) break;
          }
        }
        cov[String(win.year)] = plan.covered;
      }
    } catch (e) {
      errors.push(`${label}: ${(e as Error).message}`);
    }
    coverage[platform] = cov;
    await setSetting(db, SCAN_KEY, JSON.stringify(coverage));
  }
  if (errors.length === 0) await setSetting(db, SCAN_DAY_KEY, today);
  return { added, errors, reachedEnd: true, ran: true };
}

/** Hiç geçmiş gönderi alınmış mı ve daha eski gönderi kaldı mı? */
export async function historyState(db: SQLiteDatabase): Promise<{ count: number; canLoadOlder: boolean }> {
  const n = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM past_posts'))?.n ?? 0;
  const ends = await Promise.all((['facebook', 'instagram'] as HistoryPlatform[]).map((p) => getSetting(db, doneKey(p))));
  const cfg = await getMetaConfig(db);
  const fbOpen = ends[0] !== '1';
  const igOpen = !!cfg?.igId && ends[1] !== '1';
  return { count: n, canLoadOlder: n > 0 && (fbOpen || igOpen) };
}

/* ---------- Yeniden paylaşım ---------- */

export const REPOST_DAY_PREFIX = 'gecmis:';

/** Eski metni yapay zekâyla yeniden yazar (yasaklı ifade içeren sonuç kabul edilmez). */
export async function rewritePastText(db: SQLiteDatabase, oldText: string): Promise<{ ok: true; body: string; providerName: string } | { ok: false; message: string }> {
  if (!oldText.trim()) return { ok: false, message: 'Yeniden yazılacak metin yok.' };
  const [profile, tone] = await Promise.all([getProfile(db).catch(() => null), loadTextTone(db).catch(() => undefined)]);
  let last = 'Yapay zekâ metin yazamadı. Ayarlar > Yapay zekâ bölümünden bir metin sağlayıcısı ekleyin.';
  for (let i = 0; i < 3; i++) {
    const r = await generateText(db, buildRepostTextRequest(oldText, profile?.title ?? '', tone)).catch(() => null);
    if (!r?.ok) {
      if (r && !r.ok && 'message' in r && typeof r.message === 'string') last = r.message;
      break;
    }
    const body = cleanPostText(r.value.text);
    if (body && findBannedPhrases(body).length === 0) return { ok: true, body, providerName: r.used.providerName };
    last = 'Yapay zekânın yazdığı metin kurallara uymadı; yeniden deneyin ya da elle düzenleyin.';
  }
  return { ok: false, message: last };
}

/**
 * Geçmiş paylaşımı yeniden paylaşım olarak "Paylaşıma hazır"a ekler: görseller kopyalanır (asıl kayıt etkilenmez),
 * seçilen tarih ve saate bildirim kurulur, Facebook bağlıysa planlanır. Yeni gönderinin kimliğini döndürür.
 */
/**
 * Yeniden paylaşılacak görseli her hesaba uygun hâle getirir: JPEG'e çevrilir; Instagram'ın kabul ettiği oran
 * aralığının (4:5 dikey – 1,91:1 yatay) dışındaysa ortadan kırpılır. Okunamazsa özgün dosya kopyalanır.
 */
async function prepareForAllAccounts(file: string): Promise<string> {
  try {
    const ctx = ImageManipulator.manipulate(mediaUri(file));
    const probe = await ctx.renderAsync();
    const { width: w, height: h } = probe;
    const crop = instagramCrop(w, h);
    const out = crop ? await ImageManipulator.manipulate(mediaUri(file)).crop(crop).renderAsync() : probe;
    const saved = await out.saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });
    return await importFile(saved.uri, 'yeniden', 'jpg');
  } catch {
    const ext = /\.([a-z0-9]{2,5})$/i.exec(file)?.[1]?.toLowerCase() ?? 'jpg';
    return importFile(mediaUri(file), 'yeniden', ext);
  }
}

export async function repostPast(db: SQLiteDatabase, past: PastPost, opts: { at: Date; body: string; hashtags: string; now?: boolean }): Promise<number> {
  if (past.isVideo) throw new Error("Videolar yeniden paylaşılamaz (yalnızca kapak görseli alındı). Videoyu Instagram'dan kaydedip Galeri'den ekleyin.");
  if (past.files.length === 0) throw new Error('Bu paylaşımın görseli yok; yeniden paylaşmak için görsel gerekli.');
  const banned = findBannedPhrases(`${opts.body} ${opts.hashtags}`);
  if (banned.length > 0) throw new Error(`Metinde kullanılmaması gereken ifade var: ${banned.join(', ')}. Metni düzeltin.`);
  const copies: string[] = [];
  for (const f of (await dedupeFiles(past.files)).keep) copies.push(await prepareForAllAccounts(f));
  const stamp = toLocalStamp(opts.at);
  const day = stamp.slice(0, 10);
  const first = opts.body.split('\n').find((l) => l.trim()) ?? '';
  const title = first.length > 40 ? `${first.slice(0, 40).trim()}…` : first || 'Paylaşım';
  const postId = await addPost(db, {
    dayId: `${REPOST_DAY_PREFIX}${past.id}`,
    occStart: day,
    occEnd: day,
    name: `Yeniden · ${title}`,
    fileName: copies[0],
    slides: copies.length > 1 ? copies : undefined,
    body: opts.body.trim(),
    hashtags: opts.hashtags.trim(),
    scheduledAt: stamp,
    storyFile: null,
    category: 'gecmis',
  });
  // "Şimdi paylaş"ta bildirim/Facebook planı kurulmaz: Hazır ekranındaki Paylaş onayıyla tüm hesaplarda birlikte yayınlanır
  // (önceden Facebook arka planda tek başına gidiyordu).
  if (!opts.now) {
    const created = await getPost(db, postId);
    if (created) await scheduleReminder(db, created).catch(() => {});
  }
  return postId;
}

/** Saati gelmiş yeniden paylaşımlar en fazla bu kadar geriye dönük otomatik gönderilir. */
const DUE_WINDOW_MS = 48 * 3_600_000;
/** Normal içeriklerde kaçan Instagram/LinkedIn yayını en fazla bu kadar geç yapılır (GitHub aktarımıyla aynı sınır). */
const CATCHUP_WINDOW_MS = 24 * 3_600_000;
let dueRunning = false;

/**
 * Saati gelmiş (planlanmış) yeniden paylaşımları bağlı TÜM hesaplarda yayınlar. Uygulama açılınca ve öne gelince çalışır.
 * Facebook'ta planlanmış gönderi Facebook tarafından zaten yayınlanmıştır, yeniden gönderilmez; Instagram ve LinkedIn'in
 * sunucu tarafı planlaması olmadığı için onlar burada gönderilir. Daha önce denenip hata alan hesap yeniden denenmez
 * (hata Hazır ekranında görünür).
 *
 * Normal içeriklerde de: Facebook kendiliğinden yayınlarken Instagram ve LinkedIn yalnızca bildirime dokununca gidiyordu;
 * bildirime dokunulmazsa hiç gitmiyordu. Artık uygulama açılınca/öne gelince saati son 24 saat içinde geçmiş ve
 * "tek dokunuşla yayın" açık olan hesaplarda gönderilir. Instagram önce aynı metni arar (GitHub aktarımı paylaştıysa tekrar yok).
 */
export async function publishDueReposts(db: SQLiteDatabase, now: Date = new Date()): Promise<void> {
  if (dueRunning) return;
  dueRunning = true;
  try {
    const meta = await getMetaConfig(db);
    const li = await getLinkedInConnection(db);
    const igAuto = !!meta?.igId && meta.autoInstagram;
    // Sunucu aktarımı açıksa Facebook'a giden gönderileri Instagram'a sunucu taşır (iki kez paylaşılmasın).
    const serverIg = await serverMirrorsInstagram(db);
    const liAuto = !!li?.sub && li.auto !== false;
    const all = await getPosts(db);
    const due = (p: (typeof all)[number], win: number) => {
      const at = fromLocalStamp(p.scheduledAt).getTime();
      return at <= now.getTime() && now.getTime() - at <= win;
    };
    const posts = all.filter((p) => !isStoryDay(p.dayId) && p.category === 'gecmis' && p.status !== 'shared' && p.kind !== 'video' && due(p, DUE_WINDOW_MS));
    // Normal içerikler: yalnızca kaçan Instagram / LinkedIn yayını (Facebook kendi planıyla gider).
    // Elle paylaşıldı diye işaretlenmiş (Facebook'ta uygulamadan gitmemiş) içeriğe dokunulmaz.
    const catchUp = all.filter(
      (p) =>
        !isStoryDay(p.dayId) &&
        p.category !== 'gecmis' &&
        p.kind !== 'video' &&
        !(p.status === 'shared' && p.fbStatus !== 'published' && p.fbStatus !== 'scheduled') &&
        due(p, CATCHUP_WINDOW_MS) &&
        ((igAuto && p.igStatus == null && !(serverIg && (p.fbStatus === 'published' || p.fbStatus === 'scheduled'))) || (liAuto && p.liStatus == null)),
    );
    // Sunucunun aktardıkları: Instagram'da bulunanlar "yayınlandı" olarak işaretlenir.
    if (serverIg && igAuto) {
      const mirrored = all.filter((p) => p.category !== 'gecmis' && p.kind !== 'video' && p.igStatus == null && p.fbStatus === 'published' && due(p, CATCHUP_WINDOW_MS) && now.getTime() - fromLocalStamp(p.scheduledAt).getTime() > 10 * 60_000);
      for (const p of mirrored) await confirmInstagramMirror(db, p.id).catch(() => false);
    }
    for (const p of catchUp) {
      const jobs: Promise<unknown>[] = [];
      if (igAuto && p.igStatus == null && !(serverIg && (p.fbStatus === 'published' || p.fbStatus === 'scheduled'))) jobs.push(publishInstagram(db, p.id));
      if (liAuto && p.liStatus == null) jobs.push(publishLinkedIn(db, p.id));
      await Promise.allSettled(jobs);
      const fresh = await getPost(db, p.id);
      if (fresh && fresh.status !== 'shared' && (fresh.igStatus === 'published' || fresh.liStatus === 'published')) await markShared(db, p.id, true);
    }
    for (const p of posts) {
      const jobs: Promise<unknown>[] = [];
      if (meta?.pageId && p.fbStatus !== 'published' && p.fbStatus !== 'scheduled' && p.fbStatus !== 'error') jobs.push(publishFacebookNow(db, p.id));
      if (meta?.igId && p.igStatus == null) jobs.push(publishInstagram(db, p.id));
      if (li?.sub && li.auto !== false && p.liStatus == null) jobs.push(publishLinkedIn(db, p.id));
      await Promise.allSettled(jobs);
      const fresh = await getPost(db, p.id);
      if (fresh && fresh.status !== 'shared' && (fresh.fbStatus === 'published' || fresh.fbStatus === 'scheduled' || fresh.igStatus === 'published' || fresh.liStatus === 'published'))
        await markShared(db, p.id, true);
    }
  } finally {
    dueRunning = false;
  }
}
