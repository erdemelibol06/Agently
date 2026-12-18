import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { loadTemplateWeights } from '@/features/social/statsService';
import { mediaUri } from '@/lib/media';
import { parseTemplatePrefs, TEMPLATE_PREFS_VERSION, type TemplatePrefs } from '@/lib/templates/templates';
import { Image } from 'expo-image';
import type { Brand } from './PostCanvas';
import { loadCustomTemplates } from './customTemplates';
import { ensurePolishedLogo } from '@/features/profile/polishLogoFile';

const PREFS_KEY = 'template_prefs';

export async function loadTemplatePrefs(db: SQLiteDatabase): Promise<TemplatePrefs> {
  // Kullanıcı şablonları önce tanıtılır; yoksa onları seçen tercih okunurken düşerdi.
  await loadCustomTemplates(db).catch(() => []);
  const [raw, weights] = await Promise.all([getSetting(db, PREFS_KEY), loadTemplateWeights(db).catch(() => ({}))]);
  return { ...parseTemplatePrefs(raw), weights };
}

export async function saveTemplatePrefs(db: SQLiteDatabase, prefs: TemplatePrefs): Promise<void> {
  // Ağırlıklar performans verisinden hesaplanır, tercihlerle birlikte kaydedilmez.
  const { weights: _w, ...rest } = prefs;
  await setSetting(db, PREFS_KEY, JSON.stringify({ ...rest, v: TEMPLATE_PREFS_VERSION }));
}

const aspectCache = new Map<string, number | null>();

/** Logonun en/boy oranı; logo yalnızca kendi boyutunda çizilsin diye (geniş beyaz kutu olmadan). */
async function logoAspectOf(uri: string | null): Promise<number | null> {
  if (!uri) return null;
  if (aspectCache.has(uri)) return aspectCache.get(uri)!;
  let aspect: number | null = null;
  try {
    const ref = await Image.loadAsync(uri);
    if (ref.width > 0 && ref.height > 0) aspect = ref.width / ref.height;
  } catch {
    aspect = null;
  }
  aspectCache.set(uri, aspect);
  return aspect;
}

export async function loadBrand(db: SQLiteDatabase): Promise<Brand> {
  // Logo bir kez toparlanır (arka planda; bir sonraki açılışta yenisi kullanılır).
  ensurePolishedLogo(db).catch(() => {});
  const p = await getProfile(db);
  const logoUri = p.logoFile ? mediaUri(p.logoFile) : null;
  return {
    agencyName: p.title,
    logoUri,
    logoAspect: await logoAspectOf(logoUri),
    phone: p.phone,
    website: p.website,
    primary: p.primaryColor,
    secondary: p.secondaryColor,
    fontStyle: p.fontStyle,
  };
}

/** Profil (logo, renk, telefon) ve şablon ayarları; ekran her açıldığında tazelenir. */
export function useBrand(): { brand: Brand | null; prefs: TemplatePrefs | null; reload: () => Promise<void> } {
  const db = useSQLiteContext();
  const [brand, setBrand] = useState<Brand | null>(null);
  const [prefs, setPrefs] = useState<TemplatePrefs | null>(null);
  const reload = useCallback(async () => {
    const [b, p] = await Promise.all([loadBrand(db), loadTemplatePrefs(db)]);
    setBrand(b);
    setPrefs(p);
  }, [db]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { brand, prefs, reload };
}
