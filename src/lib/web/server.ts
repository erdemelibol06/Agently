/**
 * Web sürümü: kendi sunucumuza istek. Oturum çerezi tarayıcıda (HttpOnly) kalır; her yazma isteğine
 * CSRF koruması için X-Agently başlığı eklenir. Yalnızca web'de kullanılır.
 */
export async function serverFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Agently', '1');
  const res = await (globalThis as { __agentlyNativeFetch?: typeof fetch }).__agentlyNativeFetch!(path, {
    ...init,
    headers,
    credentials: 'same-origin',
    // Sunucumuz API yanıtında yönlendirme yapmaz. Yönlendirme, Cloudflare Access oturumunun (24 saat) bittiği anlamına gelir:
    // sayfa yenilenir, Access girişi açılır, sonra kaldığı yere döner.
    redirect: 'manual',
  });
  if (res.type === 'opaqueredirect' && typeof location !== 'undefined') {
    location.reload();
    return new Promise<Response>(() => {});
  }
  if (res.status === 401 && typeof location !== 'undefined') location.assign('/giris');
  return res;
}
