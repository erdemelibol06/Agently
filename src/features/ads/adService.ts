import type { SQLiteDatabase } from 'expo-sqlite';
import { addPost, getPost } from '@/db/contentRepository';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { loadHashtagPrefs, loadTextTone } from '@/features/content/contentService';
import { generateImage, generateText } from '@/features/ai/aiService';
import { scheduleReminder } from '@/features/ready/postService';
import { findProduct, productEntries } from '@/features/products/productService';
import type { Exporter } from '@/features/templates/ExportProvider';
import type { Brand } from '@/features/templates/PostCanvas';
import { cleanPostText, findBannedPhrases } from '@/lib/ai/prompts';
import {
  adFiles,
  applyAdCopy,
  buildAdCopyRequest,
  parseAdCopy,
  type AdCopy,
  adImagePrompt,
  adTopics,
  buildAdCaptionRequest,
  buildSceneTranslationRequest,
  builtinEnglish,
  defaultAd,
  fallbackAdCaption,
  parseAd,
  parseSceneTranslation,
  sceneKey,
  stockQueryOf,
  type AdDesign,
  type AdProductInfo,
} from '@/lib/ads/ads';
import { BACKGROUND_PRESETS, type BackgroundPreset } from '@/lib/ads/scenes';
import { buildHashtags, suggestLocalTags } from '@/lib/hashtags';
import { deleteMedia } from '@/lib/media';
import { saveToGallery } from '@/features/gallery/galleryService';
import { toLocalStamp } from '@/lib/schedule';

/**
 * Reklamlar (tanıtım görselleri): kayıt, görsel üretimi (Türkçe istem → İngilizce), dışa aktarma ve paylaşıma ekleme.
 * Sunucu yok; tasarım ve görseller telefonda kalır.
 */

export interface AdRecord {
  id: number;
  design: AdDesign;
  previewFile: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AdRow {
  id: number;
  data: string;
  preview_file: string | null;
  created_at: string;
  updated_at: string;
}

const toRecord = (r: AdRow): AdRecord | null => {
  const design = parseAd(r.data);
  return design ? { id: r.id, design, previewFile: r.preview_file, createdAt: r.created_at, updatedAt: r.updated_at } : null;
};

export const AD_DAY_PREFIX = 'reklam:';
export const isAdDay = (dayId: string) => dayId.startsWith(AD_DAY_PREFIX);

export function adProductInfos(): AdProductInfo[] {
  return productEntries().map((e) => ({ id: e.product.id, short: e.product.short, group: e.product.group, tagline: e.product.tagline }));
}

export async function listAds(db: SQLiteDatabase): Promise<AdRecord[]> {
  const rows = await db.getAllAsync<AdRow>('SELECT * FROM ads ORDER BY updated_at DESC, id DESC');
  return rows.map(toRecord).filter((r): r is AdRecord => !!r);
}

export async function getAd(db: SQLiteDatabase, id: number): Promise<AdRecord | null> {
  const r = await db.getFirstAsync<AdRow>('SELECT * FROM ads WHERE id = ?', id);
  return r ? toRecord(r) : null;
}

export async function createAd(db: SQLiteDatabase, from?: AdDesign): Promise<number> {
  const design = from ?? defaultAd(adProductInfos(), (await loadAdPrompts(db)).products);
  const now = new Date().toISOString();
  const r = await db.runAsync('INSERT INTO ads (data, created_at, updated_at) VALUES (?, ?, ?)', JSON.stringify(design), now, now);
  return r.lastInsertRowId;
}

export async function saveAd(db: SQLiteDatabase, id: number, design: AdDesign): Promise<void> {
  await db.runAsync('UPDATE ads SET data = ?, updated_at = ? WHERE id = ?', JSON.stringify(design), new Date().toISOString(), id);
}

/** Kopya: görseller paylaşılır (silinince diğerini bozmamak için dosyalar kopyada da tutulur, bkz. deleteAd). */
export async function duplicateAd(db: SQLiteDatabase, id: number): Promise<number | null> {
  const ad = await getAd(db, id);
  return ad ? createAd(db, ad.design) : null;
}

/** Reklamı siler; hiçbir başka reklamın kullanmadığı görseller de silinir. Paylaşıma eklenmiş görseller etkilenmez. */
export async function deleteAd(db: SQLiteDatabase, id: number): Promise<void> {
  const ad = await getAd(db, id);
  await db.runAsync('DELETE FROM ads WHERE id = ?', id);
  if (!ad) return;
  const others = new Set((await listAds(db)).flatMap((a) => [...adFiles(a.design), a.previewFile ?? '']));
  deleteMedia([...adFiles(ad.design), ad.previewFile ?? ''].filter((f) => f && !others.has(f)));
}

/** Değiştirilen ya da kaldırılan görseli, başka bir reklam kullanmıyorsa siler. */
export async function discardAdFile(db: SQLiteDatabase, id: number, file: string | null): Promise<void> {
  if (!file) return;
  const used = (await listAds(db)).filter((a) => a.id !== id).some((a) => adFiles(a.design).includes(file));
  if (!used) deleteMedia(file);
}

/* ---------- Reklam istemleri (İçerik > Reklamlar > Görsel istemleri) ---------- */

export interface AdPrompts {
  /** Ürün kimliği → kullanıcının düzenlediği Türkçe kart istemi. */
  products: Record<string, string>;
  /** Arka plan seçenekleri (null: hazır liste). */
  backgrounds: { name: string; tr: string }[] | null;
}

const PROMPTS_KEY = 'ad_prompts';

export async function loadAdPrompts(db: SQLiteDatabase): Promise<AdPrompts> {
  try {
    const j = JSON.parse((await getSetting(db, PROMPTS_KEY)) || '{}');
    return {
      products: j.products && typeof j.products === 'object' ? j.products : {},
      backgrounds: Array.isArray(j.backgrounds) ? j.backgrounds.filter((b: { name?: unknown; tr?: unknown }) => typeof b?.name === 'string' && typeof b?.tr === 'string') : null,
    };
  } catch {
    return { products: {}, backgrounds: null };
  }
}

export async function saveAdPrompts(db: SQLiteDatabase, p: AdPrompts): Promise<void> {
  await setSetting(db, PROMPTS_KEY, JSON.stringify(p));
}

export async function backgroundOptions(db: SQLiteDatabase): Promise<{ name: string; tr: string }[]> {
  return (await loadAdPrompts(db)).backgrounds ?? BACKGROUND_PRESETS.map(({ name, tr }: BackgroundPreset) => ({ name, tr }));
}

/* ---------- Türkçe istem → İngilizce (önbellekli) ---------- */

const CACHE_KEY = 'ad_scene_en';
const CACHE_MAX = 150;

async function readCache(db: SQLiteDatabase): Promise<Record<string, string>> {
  try {
    return JSON.parse((await getSetting(db, CACHE_KEY)) || '{}');
  } catch {
    return {};
  }
}

/**
 * Görsel modeline gidecek İngilizce sahne: hazır istemse hazır çevirisi, daha önce çevrildiyse önbellekten,
 * değilse metin modeliyle çevrilir. Metin hizmeti yoksa Türkçe olduğu gibi gönderilir (Gemini gibi modeller anlar).
 */
export async function englishScene(db: SQLiteDatabase, tr: string, kind: 'background' | 'card'): Promise<string> {
  const builtin = builtinEnglish(tr);
  if (builtin) return builtin;
  const key = sceneKey(tr);
  const cache = await readCache(db);
  if (cache[key]) return cache[key];
  const r = await generateText(db, buildSceneTranslationRequest(tr, kind)).catch(() => null);
  const en = r?.ok ? parseSceneTranslation(r.value.text) : null;
  if (!en) return tr.trim();
  const entries = Object.entries({ ...cache, [key]: en });
  await setSetting(db, CACHE_KEY, JSON.stringify(Object.fromEntries(entries.slice(-CACHE_MAX)))).catch(() => {});
  return en;
}

export type AdImageResult = { ok: true; fileName: string; providerName: string } | { ok: false; message: string };

/** Arka plan ya da kart görseli üretir. */
export async function generateAdImage(db: SQLiteDatabase, sceneTr: string, kind: 'background' | 'card', demote?: string | null): Promise<AdImageResult> {
  if (!sceneTr.trim()) return { ok: false, message: 'Önce görselde ne olacağını yazın.' };
  const en = await englishScene(db, sceneTr, kind);
  const r = await generateImage(db, { prompt: adImagePrompt(en, kind), stockQuery: stockQueryOf(en) }, { demote: demote ?? null });
  if (r.ok) {
    // Üretilen her görsel galeriye de kaydedilir (başka konularda yeniden kullanılabilir).
    await saveToGallery(db, { fileName: r.value.fileName, kind: 'image', thumbFile: null, origin: 'generated', topic: sceneTr.trim().slice(0, 80), ref: `ad:${r.value.fileName}` }).catch(() => null);
    return { ok: true, fileName: r.value.fileName, providerName: r.used.providerName };
  }
  return {
    ok: false,
    message:
      r.reason === 'no-provider'
        ? 'Görsel hizmeti ayarlanmamış. Ayarlar > Yapay zekâ bölümünden bir görsel modeli açın.'
        : r.reason === 'all-exhausted'
          ? 'Görsel hizmetlerinin bugünkü kotası doldu.'
          : 'Görsel hizmetlerine ulaşılamadı. Biraz sonra yeniden deneyin.',
  };
}

/* ---------- Reklam metinleri (yapay zekâ) ---------- */

export type AdCopyResult = { ok: true; design: AdDesign; providerName: string } | { ok: false; message: string };

/**
 * Görseldeki yazıları (üst yazı, başlık, kart açıklamaları, öne çıkanlar, çağrı) yapay zekâyla yazar.
 * Kart başlıkları (ürün adları) değişmez. Yasaklı ifade ya da bozuk yanıt gelirse en fazla üç kez dener.
 */
export async function writeAdCopy(db: SQLiteDatabase, design: AdDesign, previous?: AdCopy | null): Promise<AdCopyResult> {
  const [profile, tone] = await Promise.all([getProfile(db).catch(() => null), loadTextTone(db).catch(() => undefined)]);
  const products = design.cards.map((c) => ({
    title: c.title,
    facts: c.productId ? (findProduct(c.productId)?.facts ?? []).map((f) => f.text) : [],
  }));
  let reason: 'no-provider' | 'all-exhausted' | 'all-failed' | 'bad' = 'bad';
  for (let i = 0; i < 3; i++) {
    const r = await generateText(db, buildAdCopyRequest(design, { agencyName: profile?.title ?? '', tone, brief: design.brief, products, previous })).catch(() => null);
    if (!r) {
      reason = 'all-failed';
      break;
    }
    if (!r.ok) {
      reason = r.reason;
      break;
    }
    const copy = parseAdCopy(r.value.text, design);
    if (copy) return { ok: true, design: applyAdCopy(design, copy), providerName: r.used.providerName };
  }
  return {
    ok: false,
    message:
      reason === 'no-provider'
        ? 'Metin hizmeti ayarlanmamış. Ayarlar > Yapay zekâ bölümünden bir metin modeli açın.'
        : reason === 'all-exhausted'
          ? 'Metin hizmetlerinin bugünkü kotası doldu.'
          : reason === 'all-failed'
            ? 'Metin hizmetlerine ulaşılamadı. Biraz sonra yeniden deneyin.'
            : 'Uygun metin yazılamadı (kurallara uymayan yanıt). Yeniden deneyin.',
  };
}

/* ---------- Paylaşım ---------- */

export type CaptionResult = { ok: true; body: string; providerName: string | null };

/** Reklamın paylaşım metni: yapay zekâ (yasaklı ifade çıkarsa yeniden ister), olmazsa görseldeki yazılardan. */
export async function writeAdCaption(db: SQLiteDatabase, d: AdDesign): Promise<CaptionResult> {
  const [profile, tone] = await Promise.all([getProfile(db).catch(() => null), loadTextTone(db).catch(() => undefined)]);
  const agency = profile?.title ?? '';
  for (let i = 0; i < 3; i++) {
    const r = await generateText(db, buildAdCaptionRequest(d, agency, tone)).catch(() => null);
    if (!r?.ok) break;
    const body = cleanPostText(r.value.text);
    if (body && findBannedPhrases(body).length === 0) return { ok: true, body, providerName: r.used.providerName };
  }
  return { ok: true, body: fallbackAdCaption(d, agency), providerName: null };
}

export async function adHashtags(db: SQLiteDatabase, d: AdDesign): Promise<string> {
  const [prefs, profile] = await Promise.all([loadHashtagPrefs(db), getProfile(db).catch(() => null)]);
  return buildHashtags({
    dayName: d.headline,
    category: 'urun',
    description: adTopics(d).join(' '),
    dayTags: adTopics(d),
    agencyName: profile?.title || undefined,
    prefs,
    addressLocal: suggestLocalTags([profile?.address ?? '']),
  }).join(' ');
}

/** Reklamı 1080×1350 (hikâyede 1080×1920) görsel olarak dışa aktarır. */
export function exportAd(exporter: Exporter, design: AdDesign, brand: Brand, format: 'post' | 'story' = 'post'): Promise<string> {
  return exporter({ kind: 'ad', design, brand, format });
}

/** Görseli kaydeder, metni yazar ve "Paylaşıma hazır"a ekler (Facebook planı ve bildirim kurulur). */
export async function addAdToReady(db: SQLiteDatabase, exporter: Exporter, id: number, design: AdDesign, brand: Brand, at: Date): Promise<number> {
  const fileName = await exportAd(exporter, design, brand);
  // Hikâye sürümü üretilemezse gönderi yine eklenir.
  const storyFile = design.withStory ? await exportAd(exporter, design, brand, 'story').catch(() => null) : null;
  const [caption, hashtags] = await Promise.all([writeAdCaption(db, design), adHashtags(db, design)]);
  const stamp = toLocalStamp(at);
  const day = stamp.slice(0, 10);
  const postId = await addPost(db, {
    dayId: `${AD_DAY_PREFIX}${id}`,
    occStart: day,
    occEnd: day,
    name: `Reklam · ${design.headline.trim() || 'Tanıtım'}`,
    fileName,
    body: caption.body,
    hashtags,
    scheduledAt: stamp,
    storyFile,
    category: 'reklam',
  });
  const created = await getPost(db, postId);
  if (created) await scheduleReminder(db, created).catch(() => {});
  return postId;
}
