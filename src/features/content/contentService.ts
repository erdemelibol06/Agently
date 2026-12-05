import type { SQLiteDatabase } from 'expo-sqlite';
import { addPost, deletePoolText, getPost, getPoolText, savePoolText, type PoolText } from '@/db/contentRepository';
import { scheduleReminder } from '@/features/ready/postService';
import { removePoolItem, setPoolDayStatus, type PoolItem } from '@/db/poolRepository';
import { getBranches, getProfile, getSetting, setSetting } from '@/db/repositories';
import { generateText } from '@/features/ai/aiService';
import { dayContextOf } from '@/features/ai/samples';
import { findTerm, isGlossaryDay } from '@/features/calendar/occurrences';
import { GLOSSARY_PREFIX, glossaryPostText } from '@/lib/glossary';
import { PRODUCT_CONFIG, productOf } from '@/features/products/productService';
import { buildProductTextRequest, checkProductText, fallbackProductText, withSource, type Product, type ProductTopic } from '@/lib/products';
import { buildPostTextRequest, cleanPostText, findBannedPhrases, type DayContext } from '@/lib/ai/prompts';
import type { Occurrence } from '@/lib/calendar/engine';
import { buildHashtags, parseHashtagPrefs, suggestLocalTags, type HashtagPrefs } from '@/lib/hashtags';
import { deleteMedia, mediaUri } from '@/lib/media';
import { defaultScheduleFor } from '@/lib/schedule';
import { defaultHeadline, isTemplateId, type Headline } from '@/lib/templates/templates';
import type { ExportJob } from '@/features/templates/ExportProvider';
import { loadBrand, loadTemplatePrefs } from '@/features/templates/useBrand';

const HASHTAG_KEY = 'hashtag_prefs';

export async function loadHashtagPrefs(db: SQLiteDatabase): Promise<HashtagPrefs> {
  return parseHashtagPrefs(await getSetting(db, HASHTAG_KEY));
}

export async function saveHashtagPrefs(db: SQLiteDatabase, prefs: HashtagPrefs): Promise<void> {
  await setSetting(db, HASHTAG_KEY, JSON.stringify(prefs));
}

async function contextFor(db: SQLiteDatabase, o: Occurrence): Promise<DayContext> {
  const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
  return dayContextOf(o, agencyName);
}

export async function hashtagsFor(db: SQLiteDatabase, o: Occurrence): Promise<string> {
  const [prefs, profile, branches] = await Promise.all([loadHashtagPrefs(db), getProfile(db).catch(() => null), getBranches(db).catch(() => [])]);
  return buildHashtags({
    dayName: o.name,
    category: o.category,
    description: o.description,
    solemn: o.tone === 'solemn',
    dayTags: o.tags,
    agencyName: profile?.title || undefined,
    prefs,
    addressLocal: suggestLocalTags([profile?.address ?? '', ...branches.map((b) => b.address)]),
  }).join(' ');
}

export type TextResult = { ok: true; body: string; providerName: string; banned: string[] } | { ok: false; message: string };

/** Paylaşım metni üretir; yasaklı ifade çıkarsa en fazla iki kez yeniden ister. */
export async function writePostText(db: SQLiteDatabase, o: Occurrence, previous?: string): Promise<TextResult> {
  // Sözlük: açıklama kaynaktaki tanıma dayanır, yapay zekâya yazdırılmaz.
  if (isGlossaryDay(o.dayId)) {
    const term = findTerm(o.dayId.slice(GLOSSARY_PREFIX.length));
    if (!term) return { ok: false, message: 'Terim bulunamadı.' };
    const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
    const body = glossaryPostText(term, agencyName);
    return { ok: true, body, providerName: 'Sigorta Sözlüğü', banned: findBannedPhrases(body) };
  }
  const prod = productOf(o.dayId);
  if (prod) return writeProductText(db, prod.product, prod.topic, previous);
  const ctx = await contextFor(db, o);
  let last: { body: string; providerName: string; banned: string[] } | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await generateText(db, buildPostTextRequest(ctx, attempt === 0 ? previous : last?.body));
    if (!r.ok) {
      if (last) break;
      return {
        ok: false,
        message:
          r.reason === 'no-provider'
            ? 'Metin hizmeti ayarlanmamış.'
            : r.reason === 'all-exhausted'
              ? 'Metin hizmetlerinin bugünkü kotası doldu.'
              : 'Metin hizmetlerine ulaşılamadı.',
      };
    }
    const body = cleanPostText(r.value.text);
    last = { body, providerName: r.used.providerName, banned: findBannedPhrases(body) };
    if (last.banned.length === 0 && body.length > 0) break;
  }
  return { ok: true, ...last! };
}

/**
 * Sigorta ürünü metni: yalnızca bilgi tabanındaki (genel şartlara dayanan) bilgilerle yazılır,
 * kaynak kontrolünden geçmezse en fazla iki kez yeniden istenir. Metin hizmeti yoksa bilgiler doğrudan kullanılır.
 */
async function writeProductText(db: SQLiteDatabase, product: Product, topic: ProductTopic, previous?: string): Promise<TextResult> {
  const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
  let best: { body: string; providerName: string; banned: string[]; issues: number } | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await generateText(db, buildProductTextRequest(PRODUCT_CONFIG, product, topic, agencyName, attempt === 0 ? previous : best?.body));
    if (!r.ok) break;
    const body = withSource(cleanPostText(r.value.text), product);
    const cand = { body, providerName: r.used.providerName, banned: findBannedPhrases(body), issues: checkProductText(body, product).length };
    if (!best || cand.banned.length + cand.issues < best.banned.length + best.issues) best = cand;
    if (cand.banned.length === 0 && cand.issues === 0) break;
  }
  if (!best || best.banned.length > 0) {
    const body = withSource(fallbackProductText(PRODUCT_CONFIG, product, topic, agencyName), product);
    return { ok: true, body, providerName: 'Sigorta ürünleri bilgi tabanı', banned: findBannedPhrases(body) };
  }
  return { ok: true, body: best.body, providerName: best.providerName, banned: best.banned };
}

/** Üretim kuyruğu için: günün metni yoksa yazar. Metin hizmeti yoksa sessizce geçer. */
export async function ensureText(db: SQLiteDatabase, o: Occurrence): Promise<void> {
  if (await getPoolText(db, o.dayId, o.start)) return;
  const r = await writePostText(db, o);
  if (!r.ok) return;
  await savePoolText(db, {
    dayId: o.dayId,
    occStart: o.start,
    body: r.body,
    hashtags: await hashtagsFor(db, o),
    title: null,
    subtitle: null,
    providerName: r.providerName,
    edited: false,
  });
}

/** "Metni Yenile": yeni metin yazılır; kullanıcı hashtag veya başlığı düzenlediyse onlar korunur. */
export async function regenerateText(db: SQLiteDatabase, o: Occurrence): Promise<TextResult> {
  const current = await getPoolText(db, o.dayId, o.start);
  const r = await writePostText(db, o, current?.body || undefined);
  if (!r.ok) return r;
  await savePoolText(db, {
    dayId: o.dayId,
    occStart: o.start,
    body: r.body,
    hashtags: current?.edited ? current.hashtags : await hashtagsFor(db, o),
    title: current?.title ?? null,
    subtitle: current?.subtitle ?? null,
    providerName: r.providerName,
    edited: current?.edited ?? false,
  });
  return r;
}

export function headlineOf(o: Occurrence, text: PoolText | null): Headline {
  const d = defaultHeadline(o);
  return { title: text?.title ?? d.title, subtitle: text?.subtitle ?? d.subtitle, eyebrow: d.eyebrow };
}

export type ApproveResult = { ok: true; postId: number } | { ok: false; message: string };

/**
 * "Bunu seç ve onayla": şablonlu görsel 1080×1350 kaydedilir, içerik Paylaşıma Hazır'a geçer,
 * günün diğer alternatifleri ve taslak metni silinir.
 */
export async function approve(
  db: SQLiteDatabase,
  exporter: (job: ExportJob) => Promise<string>,
  o: Occurrence,
  item: PoolItem,
  allItems: PoolItem[],
): Promise<ApproveResult> {
  const text = await getPoolText(db, o.dayId, o.start);
  const banned = findBannedPhrases(text?.body ?? '');
  if (banned.length > 0) return { ok: false, message: `Metinde kullanılmaması gereken ifade var: ${banned.join(', ')}. Lütfen düzenleyin.` };

  const isVideo = item.kind === 'video';
  let fileName: string;
  let storyFile: string | null = null;
  if (isVideo) {
    // Hazır video olduğu gibi paylaşılır; dosya havuzdan içeriğe devredilir.
    fileName = item.fileName;
  } else {
    const [brand, prefs] = await Promise.all([loadBrand(db), loadTemplatePrefs(db)]);
    const template = isTemplateId(item.template) ? item.template : prefs.defaultId;
    try {
      fileName = await exporter({ imageUri: mediaUri(item.fileName), template, prefs, brand, headline: headlineOf(o, text) });
    } catch (e) {
      return { ok: false, message: `Görsel kaydedilemedi: ${e instanceof Error ? e.message : String(e)}` };
    }
    // Hikâye (9:16) sürümü: hikâye şablonuyla; üretilemezse gönderi yine onaylanır.
    try {
      storyFile = await exporter({ imageUri: mediaUri(item.fileName), template: prefs.storyId, prefs, brand, headline: headlineOf(o, text), format: 'story' });
    } catch {
      storyFile = null;
    }
  }

  const postId = await addPost(db, {
    dayId: o.dayId,
    occStart: o.start,
    occEnd: o.end,
    name: o.name,
    fileName,
    body: text?.body ?? '',
    hashtags: text?.hashtags ?? (await hashtagsFor(db, o)),
    scheduledAt: defaultScheduleFor(o.start),
    storyFile,
    kind: isVideo ? 'video' : 'image',
    thumbFile: isVideo ? item.thumbFile : null,
  });

  const created = await getPost(db, postId);
  if (created) await scheduleReminder(db, created).catch(() => {});

  for (const i of allItems) {
    const files = await removePoolItem(db, i.id);
    // Seçilen videonun dosyaları artık içeriğe ait; silinmez.
    deleteMedia(isVideo && i.id === item.id ? [] : files);
  }
  await deletePoolText(db, o.dayId, o.start);
  await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'done' });
  return { ok: true, postId };
}
