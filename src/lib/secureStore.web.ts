import { serverFetch } from './web/server';

/**
 * Web sürümü: anahtarlar tarayıcıda değil, sunucuda AES-256-GCM ile şifreli saklanır.
 * Tarayıcıda yalnızca açık oturum süresince bellekte tutulur.
 */
const cache = new Map<string, string | null>();

export async function secureGet(key: string): Promise<string | null> {
  if (cache.has(key)) return cache.get(key)!;
  const res = await serverFetch(`/api/secrets/${encodeURIComponent(key)}`);
  if (!res.ok) throw new Error('Anahtar okunamadı');
  const v = ((await res.json()) as { value: string | null }).value;
  cache.set(key, v);
  return v;
}

export async function secureSet(key: string, value: string): Promise<void> {
  const res = await serverFetch(`/api/secrets/${encodeURIComponent(key)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value }) });
  if (!res.ok) throw new Error('Anahtar kaydedilemedi');
  cache.set(key, value);
}

export async function secureDelete(key: string): Promise<void> {
  await secureSet(key, '');
  cache.set(key, null);
}
