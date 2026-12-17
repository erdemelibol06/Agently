import { secureDelete, secureGet, secureSet } from './secureStore';
import type { ProviderConfig } from '@/lib/ai/types';

/**
 * Yapay zekâ ve stok sitesi anahtarları veri tabanında değil, iPhone'un
 * güvenli anahtar deposunda (Keychain) tutulur ve yalnızca bu cihazda kalır.
 */

const clean = (s: string) => s.replace(/[^a-z0-9_]/gi, '');

/** 1. adımda kaydedilen "apiKey" anahtarları aynı adla okunmaya devam eder. */
function storeKey(providerId: string, fieldId: string): string {
  return fieldId === 'apiKey' ? `ai_key_${clean(providerId)}` : `ai_key_${clean(providerId)}_${clean(fieldId)}`;
}

/** Anahtarın depodaki adı (web'de sunucudaki gizli değer adı). */
export const keyStoreName = (providerId: string, fieldId: string) => storeKey(providerId, fieldId);

export async function getKey(providerId: string, fieldId: string): Promise<string | null> {
  return secureGet(storeKey(providerId, fieldId));
}

export async function setKey(providerId: string, fieldId: string, value: string): Promise<void> {
  const v = value.trim();
  if (v) await secureSet(storeKey(providerId, fieldId), v);
  else await secureDelete(storeKey(providerId, fieldId));
}

/** Anahtarların saklandığı sağlayıcı kimliği (ortak anahtarlı modellerde ana sağlayıcı). */
export function keyOwner(provider: ProviderConfig): string {
  return provider.keysFrom ?? provider.id;
}

export async function getKeys(provider: ProviderConfig): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of provider.keyFields) {
    const v = await getKey(keyOwner(provider), f.id);
    if (v) out[f.id] = v;
  }
  return out;
}

export async function deleteKeys(provider: ProviderConfig): Promise<void> {
  for (const f of provider.keyFields) await setKey(keyOwner(provider), f.id, '');
}

/** Zorunlu tüm alanlar dolu mu? Yalnızca isteğe bağlı alanı olan sağlayıcılar anahtarsız da çalışır. */
export function isConfiguredWith(provider: ProviderConfig, keys: Record<string, string>): boolean {
  return provider.keyFields.every((f) => f.optional || !!keys[f.id]);
}

/* ---------- Diğer gizli anahtarlar (ör. Meta Sayfa anahtarı) ---------- */

export async function getSecret(name: string): Promise<string | null> {
  return secureGet(`secret_${clean(name)}`);
}

export async function setSecret(name: string, value: string | null): Promise<void> {
  const v = (value ?? '').trim();
  if (v) await secureSet(`secret_${clean(name)}`, v);
  else await secureDelete(`secret_${clean(name)}`);
}

/* ---------- Yedekleme ---------- */

/** Gizli anahtarlar (getSecret/setSecret adları): sosyal medya ve video anahtarları. Eşitleme anahtarı cihaza özeldir, yedeğe girmez. */
export const BACKUP_SECRET_NAMES = ['meta_page_token', 'linkedin_token', 'video_fal_key', 'video_heygen_key'];

/** Yedeğe girebilecek tüm anahtar deposu kayıtlarının adları. */
export function backupStoreKeys(providers: ProviderConfig[]): string[] {
  const keys = new Set<string>();
  for (const p of providers) for (const f of p.keyFields) keys.add(storeKey(keyOwner(p), f.id));
  for (const n of BACKUP_SECRET_NAMES) keys.add(`secret_${clean(n)}`);
  return [...keys];
}

/** Ad listede olmayan kayıtlar yazılmaz (bozuk ya da değiştirilmiş yedeğe karşı). */
export async function readStoreKeys(names: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const n of names) {
    const v = await secureGet(n).catch(() => null);
    if (v) out[n] = v;
  }
  return out;
}

export async function writeStoreKeys(values: Record<string, string>, allowed: string[]): Promise<number> {
  let n = 0;
  for (const [k, v] of Object.entries(values)) {
    if (!allowed.includes(k) || !v) continue;
    await secureSet(k, v);
    n++;
  }
  return n;
}
