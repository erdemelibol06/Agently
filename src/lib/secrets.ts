import * as SecureStore from 'expo-secure-store';
import type { ProviderConfig } from '@/lib/ai/types';

/**
 * Yapay zekâ ve stok sitesi anahtarları veri tabanında değil, iPhone'un
 * güvenli anahtar deposunda (Keychain) tutulur ve yalnızca bu cihazda kalır.
 */

const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const clean = (s: string) => s.replace(/[^a-z0-9_]/gi, '');

/** 1. adımda kaydedilen "apiKey" anahtarları aynı adla okunmaya devam eder. */
function storeKey(providerId: string, fieldId: string): string {
  return fieldId === 'apiKey' ? `ai_key_${clean(providerId)}` : `ai_key_${clean(providerId)}_${clean(fieldId)}`;
}

export async function getKey(providerId: string, fieldId: string): Promise<string | null> {
  return SecureStore.getItemAsync(storeKey(providerId, fieldId), options);
}

export async function setKey(providerId: string, fieldId: string, value: string): Promise<void> {
  const v = value.trim();
  if (v) await SecureStore.setItemAsync(storeKey(providerId, fieldId), v, options);
  else await SecureStore.deleteItemAsync(storeKey(providerId, fieldId), options);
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
  return SecureStore.getItemAsync(`secret_${clean(name)}`, options);
}

export async function setSecret(name: string, value: string | null): Promise<void> {
  const v = (value ?? '').trim();
  if (v) await SecureStore.setItemAsync(`secret_${clean(name)}`, v, options);
  else await SecureStore.deleteItemAsync(`secret_${clean(name)}`, options);
}
