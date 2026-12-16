/**
 * Web Push (RFC 8030/8291/8292) yalnızca Web Crypto ile: VAPID imzası (ES256) ve içerik şifreleme (aes128gcm).
 * Bildirim metni uçtan uca şifrelidir: Apple/Google'ın push sunucuları içeriği göremez.
 */

const enc = new TextEncoder();
const ab = (u: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(u);

export function b64u(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64u(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) (out.set(p, o), (o += p.length));
  return out;
};

export interface VapidKeys {
  /** Özel anahtar (JWK). */
  privateJwk: JsonWebKey;
  /** Açık anahtar: sıkıştırılmamış P-256 noktası (65 bayt), base64url. Tarayıcı aboneliğinde kullanılır. */
  publicKey: string;
}

export async function generateVapidKeys(): Promise<VapidKeys> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const privateJwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
  const pub = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  return { privateJwk, publicKey: b64u(pub) };
}

/** VAPID JWT (ES256): aud = push servisinin kökü, 12 saat geçerli. */
export async function vapidAuth(keys: VapidKeys, endpoint: string, subject: string, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: nowSec + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${keys.publicKey}`;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', ab(ikm), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: ab(salt), info: ab(info) }, k, len * 8));
}

/**
 * RFC 8291 (aes128gcm) ile şifreler. `p256dh` ve `auth` tarayıcı aboneliğinden gelir (base64url).
 * Dönüş: istek gövdesi (salt | rs | idlen | keyid | şifreli metin).
 */
export async function encryptPayload(payload: Uint8Array, p256dh: string, auth: string, opts: { salt?: Uint8Array; serverKeys?: CryptoKeyPair } = {}): Promise<Uint8Array> {
  const uaPublic = fromB64u(p256dh);
  const authSecret = fromB64u(auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error('Geçersiz abonelik anahtarı');
  const as = opts.serverKeys ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', as.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', ab(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as never, as.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', ab(cek), 'AES-GCM', false, ['encrypt']);
  // Tek kayıt: içerik + 0x02 (son kayıt ayracı).
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ab(nonce) }, key, ab(concat(payload, new Uint8Array([2])))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

/** Yalnızca bilinen push servislerine gönderilir (abonelik adresi başka bir yere yönlendirilemesin). */
export function isPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.port) return false;
  const h = u.hostname.toLowerCase();
  return (
    h === 'web.push.apple.com' ||
    h.endsWith('.push.apple.com') ||
    h === 'fcm.googleapis.com' ||
    h === 'updates.push.services.mozilla.com' ||
    h.endsWith('.notify.windows.com')
  );
}

export interface PushMessage {
  title: string;
  body: string;
  /** Dokununca açılacak uygulama yolu (ör. /hazir/12). */
  url?: string;
  /** Aynı etiketli bildirim öncekinin yerine geçer. */
  tag?: string;
}

/** Tek aboneliğe gönderir. Dönüş: HTTP durumu (404/410: abonelik artık geçersiz). */
export async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, msg: PushMessage, keys: VapidKeys, subject: string, ttlSec = 24 * 3600): Promise<number> {
  if (!isPushEndpoint(sub.endpoint)) return 400;
  const body = await encryptPayload(enc.encode(JSON.stringify(msg)), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuth(keys, sub.endpoint, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttlSec),
      Urgency: 'normal',
    },
    body: ab(body),
  });
  return res.status;
}
