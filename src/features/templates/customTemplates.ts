import type { SQLiteDatabase } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getSetting, setSetting } from '@/db/repositories';
import { deleteMedia, importFile } from '@/lib/media';
import { parseCustomTemplates, setCustomTemplates, type CustomPlacement, type CustomTemplate, type CustomTemplateId } from '@/lib/templates/templates';

const KEY = 'custom_templates';
/** PNG'nin en geniş kenarı (gönderi 1080 px genişliğinde çizilir; hikâye için biraz pay). */
const MAX_SIDE = 1600;

/** Kayıtlı kullanıcı şablonlarını okur ve şablon listesine tanıtır. */
export async function loadCustomTemplates(db: SQLiteDatabase): Promise<CustomTemplate[]> {
  const list = parseCustomTemplates(await getSetting(db, KEY));
  setCustomTemplates(list);
  return list;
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
export async function convertToPng(uri: string): Promise<{ fileName: string; aspect: number }> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const { width: w, height: h } = probe;
  if (!w || !h) throw new Error('Görsel okunamadı. Başka bir dosya deneyin.');
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const ctx = ImageManipulator.manipulate(uri);
  if (scale < 1) ctx.resize({ width: Math.round(w * scale) });
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.PNG });
  const fileName = await importFile(saved.uri, 'sablon', 'png');
  return { fileName, aspect: w / h };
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
