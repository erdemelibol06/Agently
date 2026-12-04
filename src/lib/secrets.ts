import * as SecureStore from 'expo-secure-store';
import providersConfig from '@/config/aiProviders.json';

/**
 * Yapay zekâ API anahtarları veri tabanında değil, iPhone'un güvenli
 * anahtar deposunda (Keychain) tutulur ve yalnızca bu cihazda kalır.
 */

export interface AiProvider {
  id: string;
  name: string;
  keyHint: string;
}

export const AI_PROVIDERS: AiProvider[] = providersConfig.providers;

const keyName = (providerId: string) => `ai_key_${providerId.replace(/[^a-z0-9_]/gi, '')}`;
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export async function getApiKey(providerId: string): Promise<string | null> {
  return SecureStore.getItemAsync(keyName(providerId), options);
}

export async function setApiKey(providerId: string, value: string): Promise<void> {
  const v = value.trim();
  if (v) await SecureStore.setItemAsync(keyName(providerId), v, options);
  else await SecureStore.deleteItemAsync(keyName(providerId), options);
}

export async function getConfiguredProviderIds(): Promise<string[]> {
  const result: string[] = [];
  for (const p of AI_PROVIDERS) {
    if (await getApiKey(p.id)) result.push(p.id);
  }
  return result;
}
