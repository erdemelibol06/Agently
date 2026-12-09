import * as SecureStore from 'expo-secure-store';

/** Telefonda: iPhone Keychain / Android Keystore. Web sürümü secureStore.web.ts'te (sunucuda şifreli). */
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const secureGet = (key: string) => SecureStore.getItemAsync(key, options);
export const secureSet = (key: string, value: string) => SecureStore.setItemAsync(key, value, options);
export const secureDelete = (key: string) => SecureStore.deleteItemAsync(key, options);
