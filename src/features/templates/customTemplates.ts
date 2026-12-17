import type { SQLiteDatabase } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getSetting, setSetting } from '@/db/repositories';
import { deleteMedia, importFile, readMediaBytes, saveBase64Image } from '@/lib/media';
import { bytesToBase64, decodePng, encodePng } from '@/lib/png';
import { clearPlainBackground } from '@/lib/templates/clearBackground';
import { parseCustomTemplates, setCustomTemplates, type CustomPlacement, type CustomTemplate, type CustomTemplateId } from '@/lib/templates/templates';

const KEY = 'custom_templates';
/** PNG'nin en geniş kenarı (gönderi 1080 px genişliğinde çizilir; hikâye için biraz pay). */
const MAX_SIDE = 1600;

/** Kayıtlı kullanıcı şablonlarını okur ve şablon listesine tanıtır. */
export async function loadCustomTemplates(db: SQLiteDatabase): Promise<CustomTemplate[]> {
  const list = parseCustomTemplates(await getSetting(db, KEY));
  setCustomTemplates(list);
  if (!repairing && list.length) repairing = repairOpaqueTemplates(db, list).catch(() => {});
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
export async function convertToPng(uri: string): Promise<{ fileName: string; aspect: number; cleared: boolean }> {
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
  if (!fresh) return { fileName, aspect: w / h, cleared: false };
  deleteMedia(fileName);
  return { fileName: fresh, aspect: w / h, cleared: true };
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
