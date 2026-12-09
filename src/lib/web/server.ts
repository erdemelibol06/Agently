/**
 * Web sürümü: kendi sunucumuza istek. Oturum çerezi tarayıcıda (HttpOnly) kalır; her yazma isteğine
 * CSRF koruması için X-Agently başlığı eklenir. Yalnızca web'de kullanılır.
 */
export async function serverFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Agently', '1');
  const res = await (globalThis as { __agentlyNativeFetch?: typeof fetch }).__agentlyNativeFetch!(path, { ...init, headers, credentials: 'same-origin' });
  if (res.status === 401 && typeof location !== 'undefined') location.assign('/giris');
  return res;
}
