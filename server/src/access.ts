/**
 * Cloudflare Access imza doğrulaması (WEO panelindeki ile aynı yöntem).
 * Asıl adresin önünde Cloudflare Access durur: sayfa açılmadan önce yalnızca izinli e-postaya gelen
 * kodla girilir. Access giriş yapılmamış isteği zaten kenarda durdurur; sunucu yine de her istekteki
 * imzalı `Cf-Access-Jwt-Assertion` başlığını kendisi doğrular, böylece Access yanlışlıkla kapatılsa
 * ya da istek başka yoldan gelse bile veriye ulaşılamaz.
 * https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
 */

export interface AccessConfig {
  /** ör. "https://elibollar.cloudflareaccess.com" */
  teamDomain: string;
  /** Access uygulamasının AUD etiketi. */
  aud: string;
}

export class AccessError extends Error {}

export const ACCESS_HEADER = 'Cf-Access-Jwt-Assertion';
const CLOCK_SKEW_S = 60;
const JWKS_TTL_MS = 60 * 60 * 1000;
const JWKS_MIN_REFRESH_MS = 60 * 1000;

interface KeySet {
  keys: Map<string, CryptoKey>;
  fetchedAt: number;
}

export function isValidTeamDomain(value: string): boolean {
  return /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(value);
}

function b64urlBytes(part: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(part)) throw new AccessError('bad encoding');
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlJson(part: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(b64urlBytes(part)));
  } catch {
    throw new AccessError('bad token');
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export type AccessVerifier = (token: string, now?: number) => Promise<string>;

export function createAccessVerifier(config: AccessConfig, fetchFn: typeof fetch = (i, init) => fetch(i, init)): AccessVerifier {
  if (!isValidTeamDomain(config.teamDomain)) throw new Error('invalid Access team domain');
  if (!config.aud) throw new Error('missing Access AUD');
  let keySet: KeySet | null = null;

  async function loadKeys(now: number): Promise<KeySet> {
    const res = await fetchFn(`${config.teamDomain}/cdn-cgi/access/certs`);
    if (!res.ok) throw new AccessError(`certs fetch failed: ${res.status}`);
    const body: unknown = await res.json();
    const keys = new Map<string, CryptoKey>();
    const list = isRecord(body) && Array.isArray(body.keys) ? (body.keys as unknown[]) : [];
    for (const jwk of list) {
      if (!isRecord(jwk) || typeof jwk.kid !== 'string' || jwk.kty !== 'RSA') continue;
      keys.set(jwk.kid, await crypto.subtle.importKey('jwk', jwk as unknown as JsonWebKey, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    }
    keySet = { keys, fetchedAt: now };
    return keySet;
  }

  async function keyFor(kid: string, now: number): Promise<CryptoKey> {
    let set = keySet;
    if (!set || now - set.fetchedAt > JWKS_TTL_MS) set = await loadKeys(now);
    let key = set.keys.get(kid);
    // Access anahtarları döner; bilinmeyen anahtarda en fazla dakikada bir yeniden çekilir.
    if (!key && now - set.fetchedAt > JWKS_MIN_REFRESH_MS) {
      set = await loadKeys(now);
      key = set.keys.get(kid);
    }
    if (!key) throw new AccessError('unknown signing key');
    return key;
  }

  /** Doğrulanmış, küçük harfli e-posta adresini döndürür. */
  return async function verify(token: string, now = Date.now()): Promise<string> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new AccessError('malformed token');
    const [h, p, s] = parts as [string, string, string];
    const header = b64urlJson(h);
    if (!isRecord(header) || header.alg !== 'RS256' || typeof header.kid !== 'string') throw new AccessError('unsupported token');
    const key = await keyFor(header.kid, now);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) throw new AccessError('bad signature');
    const claims = b64urlJson(p);
    if (!isRecord(claims)) throw new AccessError('bad claims');
    const nowS = Math.floor(now / 1000);
    if (claims.iss !== config.teamDomain) throw new AccessError('wrong issuer');
    const aud = Array.isArray(claims.aud) ? (claims.aud as unknown[]) : [claims.aud];
    if (!aud.includes(config.aud)) throw new AccessError('wrong audience');
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < nowS) throw new AccessError('expired');
    if (typeof claims.nbf === 'number' && claims.nbf - CLOCK_SKEW_S > nowS) throw new AccessError('not yet valid');
    // Hizmet anahtarlarında e-posta yoktur; uygulama yalnızca kişiler içindir.
    if (typeof claims.email !== 'string' || !claims.email.includes('@')) throw new AccessError('no user email');
    return claims.email.toLowerCase();
  };
}

let cached: { key: string; verify: AccessVerifier } | null = null;

/** Ortam ayarından doğrulayıcı (Access ayarlı değilse null: zorunlu tutulmaz). */
export function accessVerifier(env: { ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string }): AccessVerifier | null {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const key = `${env.ACCESS_TEAM_DOMAIN}|${env.ACCESS_AUD}`;
  if (cached?.key !== key) cached = { key, verify: createAccessVerifier({ teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD }) };
  return cached.verify;
}
