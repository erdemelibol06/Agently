/**
 * Kolay Meta kurulumu (saf mantık): acentenin kendi Meta uygulamasıyla uygulama içi tarayıcıda Facebook girişi.
 * Giriş Facebook'un masaüstü/yerel uygulamalar için ayırdığı adrese yönlenir; anahtar adresten okunur,
 * sonra uygulamanın gizli koduyla uzun süreli anahtara çevrilir.
 */

import { GRAPH_VERSION, META_PERMISSIONS } from './meta';

export const META_DEV_HOME = 'https://developers.facebook.com/';
export const META_APP_CREATE = 'https://developers.facebook.com/apps/creation/';
export const OAUTH_REDIRECT = 'https://www.facebook.com/connect/login_success.html';

export const appUseCasesUrl = (appId: string) => `https://developers.facebook.com/apps/${appId}/use_cases/`;
/** Facebook Login for Business ayarları (geçerli yönlendirme adresi burada eklenir). */
export const appLoginSettingsUrl = (appId: string) => `https://developers.facebook.com/apps/${appId}/business-login/settings/`;
export const appBasicSettingsUrl = (appId: string) => `https://developers.facebook.com/apps/${appId}/settings/basic/`;

/** Giriş penceresi; `rerequest`: daha önce kapatılan izinleri yeniden sorar. */
export function oauthDialogUrl(appId: string, scopes: readonly string[] = META_PERMISSIONS, rerequest = false): string {
  const q = new URLSearchParams({
    client_id: appId,
    redirect_uri: OAUTH_REDIRECT,
    response_type: 'token',
    display: 'touch',
    scope: scopes.join(','),
    ...(rerequest ? { auth_type: 'rerequest' } : {}),
  });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${q.toString()}`;
}

export type OAuthResult = { token: string } | { error: string };

/** Facebook'un "bu adresin alan adı uygulamanın alan adlarında yok" hata sayfası mı? (Giriş ayarı yapılmamış.) */
export function isDomainErrorText(text: string): boolean {
  return /(App Domains|Uygulama Domainleri|domain of this URL|bağlantının domaini|Can.t load URL|URL Yüklenemedi)/i.test(text);
}

/** Facebook'un genel "Sorry, something went wrong" sayfası (giriş penceresi bu uygulama türünde açılamadı). */
export const isFacebookBrokenText = (text: string) => /Sorry, something went wrong|Üzgünüz, bir şeyler ters gitti/i.test(text);

/** Gezgin'in "Bu akışı mobilde desteklemiyoruz" sayfası (anahtar üretme yalnızca bilgisayarda). */
export const isMobileUnsupportedText = (text: string) =>
  /mobilde desteklemiyoruz|not supported on mobile|support this flow on mobile/i.test(text);

/** Meta'nın "Verify your session to continue" penceresi (işletme portföyü bağlanırken oturum doğrulaması istenir). */
export const isVerifySessionText = (text: string) => /Verify your session/i.test(text);

/** Uygulama oluşturma sihirbazı hâlâ açık mı (uygulama henüz oluşturulmadı)? */
export const isAppCreationUrl = (url: string) => /developers\.facebook\.com\/apps\/creation/.test(url);

/** Giriş sonrası yönlenilen adresten anahtarı ya da hatayı okur; başka bir adresse null. */
export function parseOAuthRedirect(url: string): OAuthResult | null {
  if (!url.startsWith(OAUTH_REDIRECT)) return null;
  const hash = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '';
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const h = new URLSearchParams(hash);
  const q = new URLSearchParams(query);
  const token = h.get('access_token');
  if (token) return { token };
  const reason = h.get('error_description') ?? q.get('error_description') ?? h.get('error_reason') ?? q.get('error_reason') ?? q.get('error');
  if (reason) return { error: reason.replace(/\+/g, ' ') };
  return null;
}

/** Meta geliştirici panelindeki adresten uygulama kimliği (ör. /apps/1234567890123456/dashboard/). */
export function appIdFromUrl(url: string): string | null {
  const m = url.match(/developers\.facebook\.com\/apps\/(\d{8,20})(?:[/?#]|$)/);
  return m ? m[1] : null;
}

export const isAppId = (v: string) => /^\d{8,20}$/.test(v.trim());
export const isAppSecret = (v: string) => /^[0-9a-f]{32}$/i.test(v.trim());

/** Panodaki metinden gizli kodu ayıklar (kopyalarken gelen boşluklar atılır). */
export function extractSecret(raw: string): string | null {
  const m = raw.match(/\b[0-9a-f]{32}\b/i);
  return m ? m[0].toLowerCase() : null;
}
