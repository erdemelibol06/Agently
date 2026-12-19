import { saveToGallery } from '@/features/gallery/galleryService';
import type { SQLiteDatabase } from 'expo-sqlite';
import { loadStoryPrefs } from '@/features/calendar/occurrences';
import { isStoryDay } from '@/lib/weeklyStories';
import { addPost, deletePoolText, getPost, getPoolText, savePoolText, updatePost, type PoolText } from '@/db/contentRepository';
import { trendTagOf } from '@/features/trends/trendTag';
import { scheduleReminder } from '@/features/ready/postService';
import { refreshWeeklySummary } from '@/features/notifications/weeklySummary';
import { getShareDate, getShareTime, removePoolItem, setPoolDayStatus, type PoolItem } from '@/db/poolRepository';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { generateText } from '@/features/ai/aiService';
import { dayContextOf } from '@/features/ai/samples';
import { findTerm, isGlossaryDay } from '@/features/calendar/occurrences';
import { GLOSSARY_PREFIX, glossaryPostText } from '@/lib/glossary';
import { PRODUCT_CONFIG, productOf } from '@/features/products/productService';
import { buildProductTextRequest, checkProductText, factsFor, fallbackProductText, stripSource, type Product, type ProductTopic } from '@/lib/products';
import { buildCardRequest, fallbackExtras, iconFor, parseCardResponse, parseExtras, type CardSource } from '@/lib/templates/cards';
import { buildPostTextRequest, cleanPostText, findBannedPhrases, type DayContext } from '@/lib/ai/prompts';
import { parseTone, TONE_KEY, type TextTone } from '@/lib/ai/tone';
import type { Occurrence } from '@/lib/calendar/engine';
import { buildHashtags, parseHashtagPrefs, suggestLocalTags, type HashtagPrefs } from '@/lib/hashtags';
import { deleteMedia, mediaUri } from '@/lib/media';
import { scheduleWithTime } from '@/lib/schedule';
import { defaultHeadline, effectiveTemplate, type Headline, type TemplateId } from '@/lib/templates/templates';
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
  return { ...dayContextOf(o, agencyName), textTone: await loadTextTone(db), place: await placeFor(db) };
}

/** Arama kelimeleri için bölge: Hashtag ayarlarındaki konum, yoksa adresten (ilçe, il). */
async function placeFor(db: SQLiteDatabase): Promise<string | undefined> {
  const [prefs, profile] = await Promise.all([loadHashtagPrefs(db), getProfile(db).catch(() => null)]);
  const list = prefs.local.length > 0 ? prefs.local : suggestLocalTags([profile?.address ?? '']).slice(-2).reverse();
  return list.length > 0 ? list.slice(0, 2).join(', ') : undefined;
}

export async function loadTextTone(db: SQLiteDatabase): Promise<TextTone> {
  return parseTone(await getSetting(db, TONE_KEY).catch(() => null));
}

export async function saveTextTone(db: SQLiteDatabase, tone: TextTone): Promise<void> {
  await setSetting(db, TONE_KEY, tone);
}

export async function hashtagsFor(db: SQLiteDatabase, o: Occurrence): Promise<string> {
  const [prefs, profile] = await Promise.all([loadHashtagPrefs(db), getProfile(db).catch(() => null)]);
  return buildHashtags({
    dayName: o.name,
    category: o.category,
    description: o.description,
    solemn: o.tone === 'solemn',
    dayTags: o.tags,
    agencyName: profile?.title || undefined,
    prefs,
    addressLocal: suggestLocalTags([profile?.address ?? '']),
  }).join(' ');
}

export type TextResult = { ok: true; body: string; providerName: string; banned: string[] } | { ok: false; message: string };

/** Paylaşım metni üretir; yasaklı ifade çıkarsa en fazla iki kez yeniden ister. */
export async function writePostText(db: SQLiteDatabase, o: Occurrence, previous?: string, tone?: TextTone): Promise<TextResult> {
  // Sözlük: açıklama kaynaktaki tanıma dayanır, yapay zekâya yazdırılmaz.
  if (isGlossaryDay(o.dayId)) {
    const term = findTerm(o.dayId.slice(GLOSSARY_PREFIX.length));
    if (!term) return { ok: false, message: 'Terim bulunamadı.' };
    const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
    const body = glossaryPostText(term, agencyName);
    return { ok: true, body, providerName: 'Sigorta Sözlüğü', banned: findBannedPhrases(body) };
  }
  const prod = productOf(o.dayId);
  if (prod) return writeProductText(db, prod.product, prod.topic, previous, o.campaign?.context, tone);
  const base = await contextFor(db, o);
  // Tek seferlik ton ("Daha kısa / samimi / resmî"): Ayarlar'daki ton değişmez.
  const ctx = tone ? { ...base, textTone: tone } : base;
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
async function writeProductText(db: SQLiteDatabase, product: Product, topic: ProductTopic, previous?: string, period?: string, oneOffTone?: TextTone): Promise<TextResult> {
  const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
  const tone = oneOffTone ?? (await loadTextTone(db));
  const place = await placeFor(db);
  let best: { body: string; providerName: string; banned: string[]; issues: number } | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await generateText(db, buildProductTextRequest(PRODUCT_CONFIG, product, topic, agencyName, attempt === 0 ? previous : best?.body, tone, period, place));
    if (!r.ok) break;
    const body = stripSource(cleanPostText(r.value.text));
    const cand = { body, providerName: r.used.providerName, banned: findBannedPhrases(body), issues: checkProductText(body, product).length };
    if (!best || cand.banned.length + cand.issues < best.banned.length + best.issues) best = cand;
    if (cand.banned.length === 0 && cand.issues === 0) break;
  }
  if (!best || best.banned.length > 0) {
    const body = fallbackProductText(PRODUCT_CONFIG, product, topic, agencyName);
    return { ok: true, body, providerName: 'Sigorta ürünleri bilgi tabanı', banned: findBannedPhrases(body) };
  }
  return { ok: true, body: best.body, providerName: best.providerName, banned: best.banned };
}

/** Bilgi kartlarının dayanağı: ürünlerde konu bilgileri, sözlükte terimin açıklaması, diğer günlerde açıklama. */
export function cardSourceOf(o: Occurrence): CardSource {
  const headline = o.headline ?? o.name;
  const prod = productOf(o.dayId);
  if (prod) return { name: o.name, headline, facts: factsFor(prod.product, prod.topic) };
  if (isGlossaryDay(o.dayId)) {
    const term = findTerm(o.dayId.slice(GLOSSARY_PREFIX.length));
    if (term) return { name: o.name, headline, facts: [term.explanation] };
  }
  return { name: o.name, headline, description: o.description, solemn: o.tone === 'solemn' };
}

/** Bilgi kartı içeriği (soru, cevap, 3 madde) yazar; metin hizmeti yoksa bilgilerden kısaltır. */
export async function writeCardExtras(db: SQLiteDatabase, o: Occurrence): Promise<string> {
  const src = cardSourceOf(o);
  const r = await generateText(db, buildCardRequest(src));
  const card = (r.ok ? parseCardResponse(r.value.text) : null) ?? fallbackExtras(src);
  return JSON.stringify(card);
}

/** Günün kart içeriği yoksa yazar ve kaydeder (bilgi kartı şablonu seçildiğinde de çağrılır). */
export async function ensureCardExtras(db: SQLiteDatabase, o: Occurrence): Promise<void> {
  const text = await getPoolText(db, o.dayId, o.start);
  if (!text || text.extras) return;
  await savePoolText(db, { ...text, extras: await writeCardExtras(db, o) });
}

/** Üretim kuyruğu için: günün metni yoksa yazar. Metin hizmeti yoksa sessizce geçer. */
export async function ensureText(db: SQLiteDatabase, o: Occurrence): Promise<void> {
  if (await getPoolText(db, o.dayId, o.start)) return;
  // Yalnızca hikâye: hikâyede metin görünmez; yapay zekâ kullanılmaz.
  if (isStoryDay(o.dayId)) {
    await savePoolText(db, { dayId: o.dayId, occStart: o.start, body: o.headline ?? o.name, hashtags: '', title: null, subtitle: null, providerName: null, edited: false, extras: null });
    return;
  }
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
    extras: await writeCardExtras(db, o),
  });
}

/** "Metni Yenile": yeni metin yazılır; kullanıcı hashtag veya başlığı düzenlediyse onlar korunur. */
/** Metni yeniden yazar; `tone` verilirse yalnızca bu seferlik o üslupla (Daha kısa / samimi / resmî). */
export async function regenerateText(db: SQLiteDatabase, o: Occurrence, tone?: TextTone): Promise<TextResult> {
  const current = await getPoolText(db, o.dayId, o.start);
  const r = await writePostText(db, o, current?.body || undefined, tone);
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
  const prod = productOf(o.dayId);
  return {
    title: text?.title ?? d.title,
    subtitle: text?.subtitle ?? d.subtitle,
    eyebrow: d.eyebrow,
    card: parseExtras(text?.extras) ?? fallbackExtras(cardSourceOf(o)),
    icon: iconFor(o.category, prod?.product.group, prod?.product.id),
  };
}

/** Karusel sayfaları: kapak + her madde bir sayfa + iletişim sayfası. */
export function carouselHeadlines(h: Headline): Headline[] {
  const points = h.card?.points ?? [];
  const total = points.length + 2;
  return [
    ...points.map((text, i) => ({ ...h, slide: { kind: 'point' as const, index: i + 2, total, text } })),
    { ...h, slide: { kind: 'end' as const, index: total, total } },
  ];
}

const isCarousel = (t: TemplateId) => t === 'karusel';

export type ApproveResult = { ok: true; postId: number } | { ok: false; message: string };

/**
 * "Bunu seç ve onayla": şablonlu görsel 1080×1350 kaydedilir, içerik Onaylandı'ya geçer,
 * günün diğer alternatifleri ve taslak metni silinir.
 */
export async function approve(
  db: SQLiteDatabase,
  exporter: (job: ExportJob) => Promise<string>,
  o: Occurrence,
  item: PoolItem,
  allItems: PoolItem[],
  channels: string | null = null,
): Promise<ApproveResult> {
  const text = await getPoolText(db, o.dayId, o.start);
  const banned = findBannedPhrases(text?.body ?? '');
  if (banned.length > 0) return { ok: false, message: `Metinde kullanılmaması gereken ifade var: ${banned.join(', ')}. Lütfen düzenleyin.` };

  const isVideo = item.kind === 'video';
  let fileName: string;
  let storyFile: string | null = null;
  let usedTemplate: string | null = null;
  const slides: string[] = [];
  if (isVideo) {
    // Hazır video olduğu gibi paylaşılır; dosya havuzdan içeriğe devredilir.
    fileName = item.fileName;
  } else {
    const [brand, prefs] = await Promise.all([loadBrand(db), loadTemplatePrefs(db)]);
    const template = effectiveTemplate(item.template, prefs, o.category, `${o.dayId}|${o.start}`);
    const headline = headlineOf(o, text);
    usedTemplate = template;
    try {
      fileName = await exporter({ imageUri: mediaUri(item.fileName), template, prefs, brand, headline });
      if (isCarousel(template)) {
        // Karusel: kapak + madde sayfaları + iletişim sayfası ayrı görseller olarak kaydedilir.
        slides.push(fileName);
        for (const h of carouselHeadlines(headline)) slides.push(await exporter({ imageUri: mediaUri(item.fileName), template, prefs, brand, headline: h }));
      }
    } catch (e) {
      deleteMedia(slides);
      return { ok: false, message: `Görsel kaydedilemedi: ${e instanceof Error ? e.message : String(e)}` };
    }
    // Hikâye (9:16) sürümü: hikâye şablonuyla; üretilemezse gönderi yine onaylanır.
    try {
      storyFile = await exporter({ imageUri: mediaUri(item.fileName), template: prefs.storyId, prefs, brand, headline, format: 'story' });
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
    scheduledAt: scheduleWithTime(
      (await getShareDate(db, o.dayId, o.start)) ?? o.start,
      (await getShareTime(db, o.dayId, o.start)) ?? (isStoryDay(o.dayId) ? (await loadStoryPrefs(db)).time : null),
    ),
    storyFile,
    kind: isVideo ? 'video' : 'image',
    thumbFile: isVideo ? item.thumbFile : null,
    slides,
    template: usedTemplate,
    category: o.campaign ? 'kampanya' : o.category,
    channels: isStoryDay(o.dayId) ? null : channels,
  });

  // Gündemden hazırlanan içerik: konunun kendi etiketi (ör. #GTA6) tek gündem etiketi olur.
  const trendTag = await trendTagOf(db, o.dayId);
  if (trendTag) await updatePost(db, postId, { agendaTags: trendTag });
  const created = await getPost(db, postId);
  if (created) await scheduleReminder(db, created).catch(() => {});
  void refreshWeeklySummary(db).catch(() => {});

  for (const i of allItems) {
    // Seçilmeyen alternatifler Galeri'de kalır (üretimde kopyası alınmadıysa şimdi alınır; aynı kayıt iki kez eklenmez).
    if (i.id !== item.id && i.source !== 'gallery') {
      await saveToGallery(db, {
        fileName: i.fileName,
        kind: i.kind,
        thumbFile: i.thumbFile,
        origin: i.source === 'external' && i.providerName !== 'Video' ? 'uploaded' : 'generated',
        topic: o.name,
        providerName: i.providerName,
        author: i.author,
        sourceUrl: i.sourceUrl,
        ref: `pool:${i.id}`,
      });
    }
    const files = await removePoolItem(db, i.id);
    // Seçilen videonun dosyaları artık içeriğe ait; silinmez.
    deleteMedia(isVideo && i.id === item.id ? [] : files);
  }
  await deletePoolText(db, o.dayId, o.start);
  await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'done' });
  return { ok: true, postId };
}
