import type { SQLiteDatabase } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getSetting, setSetting } from '@/db/repositories';
import { deleteMedia, importFile, readMediaBytes, saveBase64Image } from '@/lib/media';
import { bytesToBase64, decodePng, encodePng } from '@/lib/png';
import { clearPlainBackground, tidyTemplate } from '@/lib/templates/clearBackground';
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

/** Toparlanmış kopya (kenar çizgisi, boşluk, kirli beyaz); değişmediyse null. */
async function tidyCopy(fileName: string): Promise<{ fileName: string; aspect: number; placement: CustomPlacement } | null> {
  const r = tidyTemplate(decodePng(await readMediaBytes(fileName)));
  if (!r) return null;
  const saved = await saveBase64Image(bytesToBase64(encodePng(r.pixels)), 'image/png', 'sablon');
  return { fileName: saved, aspect: r.aspect, placement: r.placement };
}

const TIDY_KEY = 'custom_templates_tidied';

/**
 * Daha önce eklenmiş şablonları bir kez toparlar. "Tam çerçeve" seçilmiş ama aslında alt/üst bant olan şablon
 * banda çevrilir; böylece kare bir bant dikey gönderide uzamaz, tam genişlikte ve oranı korunarak çizilir.
 */
async function tidyExisting(db: SQLiteDatabase): Promise<void> {
  const done = new Set<string>(JSON.parse((await getSetting(db, TIDY_KEY)) ?? '[]') as string[]);
  const list = parseCustomTemplates(await getSetting(db, KEY));
  const todo = list.filter((c) => !done.has(c.fileName));
  if (!todo.length) return;
  const swaps = new Map<string, { fileName: string; aspect: number; placement: CustomPlacement }>();
  for (const c of todo) {
    const t = await tidyCopy(c.fileName).catch(() => null);
    if (t) swaps.set(c.fileName, t);
    done.add(t?.fileName ?? c.fileName);
  }
  if (swaps.size) {
    const latest = parseCustomTemplates(await getSetting(db, KEY));
    await saveList(
      db,
      latest.map((c) => {
        const t = swaps.get(c.fileName);
        if (!t) return c;
        return { ...c, fileName: t.fileName, aspect: t.aspect, placement: t.placement === 'tam' ? c.placement : t.placement };
      }),
    );
    // Eski dosya silinmez: başka bir cihaz eşitlenene kadar onu göstermeye devam edebilir.
  }
  await setSetting(db, TIDY_KEY, JSON.stringify([...done].slice(-50)));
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
export async function convertToPng(uri: string): Promise<{ fileName: string; aspect: number; cleared: boolean; placement?: CustomPlacement }> {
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
  // Kenar çizgileri ve boşluk kırpılır; bant olduğu anlaşılırsa yerleşim önerilir.
  const tidy = await tidyCopy(base).catch(() => null);
  if (!tidy) return { fileName: base, aspect: w / h, cleared: !!fresh };
  deleteMedia(base);
  return { fileName: tidy.fileName, aspect: tidy.aspect, cleared: !!fresh, placement: tidy.placement };
}

export interface CustomTemplateInput {
  name: string;
  fileName: string;
  aspect: number;
  placement: CustomPlacement;
  showHeadline: boolean;
  group: CustomTemplate['group'];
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
  };
  if (old && old.fileName !== item.fileName) deleteMedia(old.fileName);
  await saveList(db, old ? list.map((c) => (c.id === old.id ? item : c)) : [item, ...list]);
  return item;
}

/** Şablonu ve PNG dosyasını siler; onu kullanan içerikler varsayılan şablona döner. */
export async function deleteCustomTemplate(db: SQLiteDatabase, id: CustomTemplateId): Promise<void> {
  const list = await loadCustomTemplates(db);
  const item = list.find((c) => c.id === id);
  if (!item) return;
  deleteMedia(item.fileName);
  await saveList(db, list.filter((c) => c.id !== id));
}
