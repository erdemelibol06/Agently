/**
 * Telefonda bir medya dosyası henüz indirilmemişse küçük resimler sunucudan gösterilir.
 * Eşitleme hedefi (adres + anahtar) eşitleme sırasında buraya bırakılır.
 */
let target: { base: string; token: string } | null = null;

export function setRemoteMediaTarget(t: { base: string; token: string | null } | null): void {
  target = t && t.base && t.token ? { base: t.base, token: t.token } : null;
}

export function remoteMediaSource(fileName: string): { uri: string; headers: Record<string, string> } | null {
  if (!target || !/^[a-z0-9._-]+$/i.test(fileName)) return null;
  return { uri: `${target.base}/api/media/${encodeURIComponent(fileName)}`, headers: { Authorization: `Bearer ${target.token}` } };
}
