import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { mediaUri } from '@/lib/media';
import { parseTemplatePrefs, type TemplatePrefs } from '@/lib/templates/templates';
import type { Brand } from './PostCanvas';

const PREFS_KEY = 'template_prefs';

export async function loadTemplatePrefs(db: SQLiteDatabase): Promise<TemplatePrefs> {
  return parseTemplatePrefs(await getSetting(db, PREFS_KEY));
}

export async function saveTemplatePrefs(db: SQLiteDatabase, prefs: TemplatePrefs): Promise<void> {
  await setSetting(db, PREFS_KEY, JSON.stringify(prefs));
}

export async function loadBrand(db: SQLiteDatabase): Promise<Brand> {
  const p = await getProfile(db);
  return {
    agencyName: p.title,
    logoUri: p.logoFile ? mediaUri(p.logoFile) : null,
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
