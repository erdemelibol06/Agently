import type { SQLiteDatabase } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getSetting, setSetting } from '@/db/repositories';
import { deleteMedia, importFile, readMediaBytes, saveBase64Image } from '@/lib/media';
import { bytesToBase64, decodePng, encodePng } from '@/lib/png';
import { clearPlainBackground, tidyTemplate } from '@/lib/templates/clearBackground';
import { upscale2x } from '@/lib/templates/upscale';
import { parseCustomTemplates, setCustomTemplates, type CustomPlacement, type CustomTemplate, type CustomTemplateId } from '@/lib/templates/templates';

const KEY = 'custom_templates';
/** PNG'nin en geniş kenarı (gönderi 1080 px genişliğinde çizilir; hikâye için biraz pay). */
const MAX_SIDE = 1600;

/** Kayıtlı kullanıcı şablonlarını okur ve şablon listesine tanıtır. */
export async function loadCustomTemplates(db: SQLiteDatabase): Promise<CustomTemplate[]> {
  const list = parseCustomTemplates(await getSetting(db, KEY));
  setCustomTemplates(list);
  if (!repairing && list.length) repairing = repairOpaqueTemplates(db, list).then(() => tidyExisting(db)).catch(() => {});
  return list;
}

/**
 * PNG dosyasının düz (saydam olmayan) zeminini saydam yapar. Değiştiyse yeni dosyanın adını, değişmediyse null döner.
 * Böylece beyaz zeminli bir şablon fotoğrafın üstünü kapatmaz.
 */
async function clearedCopy(fileName: string): Promise<string | null> {
  const px = decodePng(await readMediaBytes(fileName));
  if (!clearPlainBackground(px)) return null;
  return saveBase64Image(bytesToBase64(encodePng(px)), 'image/png', 'sablon');
}

const REPAIR_KEY = 'custom_templates_bg_checked';
let repairing: Promise<void> | null = null;

/** Daha önce eklenmiş, zemini saydam olmayan şablonları bir kez onarır (her dosya bir kez denetlenir). */
async function repairOpaqueTemplates(db: SQLiteDatabase, list: CustomTemplate[]): Promise<void> {
  const checked = new Set<string>(JSON.parse((await getSetting(db, REPAIR_KEY)) ?? '[]') as string[]);
  const todo = list.filter((c) => !checked.has(c.fileName));
  if (!todo.length) return;
  const swaps = new Map<string, string>();
  for (const c of todo) {
    const fresh = await clearedCopy(c.fileName).catch(() => null);
    if (fresh) swaps.set(c.fileName, fresh);
    checked.add(fresh ?? c.fileName);
  }
  if (swaps.size) {
    const latest = parseCustomTemplates(await getSetting(db, KEY));
    await saveList(db, latest.map((c) => (swaps.has(c.fileName) ? { ...c, fileName: swaps.get(c.fileName)! } : c)));
    deleteMedia([...swaps.keys()]);
  }
  await setSetting(db, REPAIR_KEY, JSON.stringify([...checked].slice(-50)));
}

export interface TidyInfo {
  fileName: string;
  aspect: number;
  placement: CustomPlacement;
  natural: number;
  align: 'sol' | 'orta' | 'sag';
}

/**
 * Toparlanmış kopya: kenar çizgisi ve boşluk kırpılır, kirli beyazlar temizlenir; bant düşük çözünürlüklüyse
 * 2 kat büyütülüp keskinleştirilir. Değişecek bir şey yoksa null.
 */
async function tidyCopy(fileName: string): Promise<TidyInfo | null> {
  const r = tidyTemplate(decodePng(await readMediaBytes(fileName)));
  if (!r) return null;
  const px = r.placement !== 'tam' && r.pixels.width < 1200 ? upscale2x(r.pixels) : r.pixels;
  const saved = await saveBase64Image(bytesToBase64(encodePng(px)), 'image/png', 'sablon');
  return { fileName: saved, aspect: r.aspect, placement: r.placement, natural: r.natural, align: r.align };
}

const TIDY_V1_KEY = 'custom_templates_tidied';
const TIDY_VERSION = 2;

/**
 * Daha önce eklenmiş şablonları bir kez toparlar. "Tam çerçeve" seçilmiş ama aslında alt/üst bant olan şablon
 * banda çevrilir ve asıl boyutunda, asıl yerinde çizilir (kare bant dikey gönderide uzamaz, fotoğrafı kapatmaz).
 * Mümkünse şablonun ilk dosyasından başlanır (önceki sürümün tam genişliğe yaydığı bant geri alınır).
 */
async function tidyExisting(db: SQLiteDatabase): Promise<void> {
  const list = parseCustomTemplates(await getSetting(db, KEY));
  const todo = list.filter((c) => (c.v ?? 0) < TIDY_VERSION);
  if (!todo.length) return;
  // Önceki sürümün toparladığı şablonun ilk dosyası: zemin onarımı listesinde olup hiçbir şablonun kullanmadığı tek dosya.
  const v1 = new Set<string>(JSON.parse((await getSetting(db, TIDY_V1_KEY)) ?? '[]') as string[]);
  const checked = JSON.parse((await getSetting(db, REPAIR_KEY)) ?? '[]') as string[];
  const used = new Set(list.map((c) => c.fileName));
  const orphans = checked.filter((f) => !used.has(f));
  const v1Done = todo.filter((c) => v1.has(c.fileName));
  const results = new Map<string, Partial<CustomTemplate>>();
  for (const c of todo) {
    const source = c.source ?? (v1Done.length === 1 && orphans.length === 1 && v1Done[0] === c ? orphans[0] : c.fileName);
    const t = await tidyCopy(source).catch(() => null);
    results.set(
      c.id,
      t
        ? {
            fileName: t.fileName,
            aspect: t.aspect,
            placement: t.placement === 'tam' ? c.placement : t.placement,
            size: t.natural,
            align: t.align,
            source,
            v: TIDY_VERSION,
          }
        : { source, v: TIDY_VERSION },
    );
  }
  const latest = parseCustomTemplates(await getSetting(db, KEY));
  // Eski dosyalar silinmez: başka bir cihaz eşitlenene kadar onları göstermeye devam edebilir.
  await saveList(db, latest.map((c) => (results.has(c.id) && (c.v ?? 0) < TIDY_VERSION ? { ...c, ...results.get(c.id) } : c)));
}

async function saveList(db: SQLiteDatabase, list: CustomTemplate[]): Promise<void> {
  await setSetting(db, KEY, JSON.stringify(list));
  setCustomTemplates(list);
}

export type PickedTemplate = { status: 'ok'; uri: string; width: number; height: number } | { status: 'cancelled' } | { status: 'denied' };

/** Telefondan şablon görseli seçer (PNG, JPG, HEIC…); saydamlık korunur. */
export async function pickTemplateImage(): Promise<PickedTemplate> {
  const perm = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (!perm.granted && !(await ImagePicker.requestMediaLibraryPermissionsAsync()).granted) return { status: 'denied' };
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false });
  if (res.canceled || !res.assets?.[0]) return { status: 'cancelled' };
  const a = res.assets[0];
  return { status: 'ok', uri: a.uri, width: a.width, height: a.height };
}

/** Seçilen görseli PNG'ye çevirir (gerekirse küçültür) ve medya klasörüne kaydeder. */
export interface ConvertedTemplate {
  fileName: string;
  aspect: number;
  cleared: boolean;
  /** İlk (toparlanmamış) PNG. */
  source: string;
  placement?: CustomPlacement;
  natural?: number;
  align?: 'sol' | 'orta' | 'sag';
}

export async function convertToPng(uri: string): Promise<ConvertedTemplate> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const { width: w, height: h } = probe;
  if (!w || !h) throw new Error('Görsel okunamadı. Başka bir dosya deneyin.');
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const ctx = ImageManipulator.manipulate(uri);
  if (scale < 1) ctx.resize({ width: Math.round(w * scale) });
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.PNG });
  const fileName = await importFile(saved.uri, 'sablon', 'png');
  const fresh = await clearedCopy(fileName).catch(() => null);
  if (fresh) deleteMedia(fileName);
  const base = fresh ?? fileName;
  // Kenar çizgileri ve boşluk kırpılır, bant netleştirilir; bant olduğu anlaşılırsa yeri ve asıl boyutu önerilir.
  const tidy = await tidyCopy(base).catch(() => null);
  if (!tidy) return { fileName: base, aspect: w / h, cleared: !!fresh, source: base };
  return { fileName: tidy.fileName, aspect: tidy.aspect, cleared: !!fresh, source: base, placement: tidy.placement, natural: tidy.natural, align: tidy.align };
}

export interface CustomTemplateInput {
  name: string;
  fileName: string;
  aspect: number;
  placement: CustomPlacement;
  showHeadline: boolean;
  group: CustomTemplate['group'];
  size?: number;
  align?: CustomTemplate['align'];
  inset?: boolean;
  source?: string;
}

/** Yeni şablon ekler ya da var olanı günceller (görsel değiştiyse eski PNG silinir). */
export async function saveCustomTemplate(db: SQLiteDatabase, input: CustomTemplateInput, id?: CustomTemplateId): Promise<CustomTemplate> {
  const list = await loadCustomTemplates(db);
  const old = id ? list.find((c) => c.id === id) : undefined;
  const item: CustomTemplate = {
    id: old?.id ?? (`ozel-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` as CustomTemplateId),
    name: input.name.trim() || 'Şablonum',
    fileName: input.fileName,
    aspect: input.aspect,
    placement: input.placement,
    showHeadline: input.showHeadline,
    group: input.group,
    ...(input.size != null ? { size: input.size } : null),
    ...(input.align ? { align: input.align } : null),
    ...(input.inset ? { inset: true } : null),
    ...(input.source ?? old?.source ? { source: input.source ?? old?.source } : null),
    v: TIDY_VERSION,
  };
  await saveList(db, old ? list.map((c) => (c.id === old.id ? item : c)) : [item, ...list]);
  return item;
}

/** Şablonu ve PNG dosyasını siler; onu kullanan içerikler varsayılan şablona döner. */
export async function deleteCustomTemplate(db: SQLiteDatabase, id: CustomTemplateId): Promise<void> {
  const list = await loadCustomTemplates(db);
  const item = list.find((c) => c.id === id);
  if (!item) return;
  const rest = list.filter((c) => c.id !== id);
  // Aynı görseli kullanan başka şablon (ör. aynı bandın başka görünümü) varsa dosya silinmez.
  const inUse = new Set(rest.flatMap((c) => [c.fileName, c.source ?? '']));
  deleteMedia([item.fileName, item.source ?? ''].filter((f) => f && !inUse.has(f)));
  await saveList(db, rest);
}
