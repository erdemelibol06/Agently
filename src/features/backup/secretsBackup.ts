import type { SQLiteDatabase } from 'expo-sqlite';
import { getRandomBytes } from 'expo-crypto';
import { getSetting, setSetting } from '@/db/repositories';
import { PROVIDERS } from '@/features/ai/aiService';
import { backupStoreKeys, readStoreKeys, writeStoreKeys } from '@/lib/secrets';
import { openSecrets, sealSecrets, type SecretsBox } from '@/lib/secretsBox';

/** Anahtarla birlikte taşınması gereken cihaz ayarları (Facebook sayfası bilgisi). */
const SECRET_SETTINGS = ['social_meta'];

/** Bu cihazdaki anahtarlar ve bağlantılar, parolayla şifrelenmiş olarak. Hiç anahtar yoksa null. */
export async function sealDeviceSecrets(db: SQLiteDatabase, password: string): Promise<SecretsBox | null> {
  const keys = await readStoreKeys(backupStoreKeys(PROVIDERS));
  if (Object.keys(keys).length === 0) return null;
  const settings: Record<string, string> = {};
  for (const k of SECRET_SETTINGS) {
    const v = await getSetting(db, k).catch(() => null);
    if (v) settings[k] = v;
  }
  return sealSecrets({ keys, settings }, password, (n) => getRandomBytes(n));
}

/** Parolayı doğrular ve çözülmüş içeriği döndürür (yazmadan önce; yanlış parolada hata). */
export const openBackupSecrets = openSecrets;

/** Çözülmüş anahtarları bu cihaza yazar; yazılan anahtar sayısını döndürür. */
export async function applyDeviceSecrets(db: SQLiteDatabase, payload: { keys: Record<string, string>; settings: Record<string, string> }): Promise<number> {
  const n = await writeStoreKeys(payload.keys, backupStoreKeys(PROVIDERS));
  for (const k of SECRET_SETTINGS) if (payload.settings[k]) await setSetting(db, k, payload.settings[k]);
  return n;
}
