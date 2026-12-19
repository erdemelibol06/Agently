/** Küçük yardımcılar: kodlama, özet, şifreleme, zaman. */

export interface Env {
  DB: D1Database;
  /** Görsel parçaları için ikinci veri tabanı (media_files.shard = 1). */
  MEDIA2?: D1Database;
  /** AES-256-GCM ana anahtarı (base64, 32 bayt). Anahtarlar ve belirteçler bununla şifrelenir. */
  MASTER_KEY: string;
  /** İlk kurulum kodunun SHA-256 özeti (hex). Kod yalnızca hiç passkey yokken işe yarar. */
  SETUP_CODE_HASH: string;
  /** Sunucunun adresi (bildirim imzasında iletişim bilgisi olarak). */
  PUBLIC_ORIGIN?: string;
  /** Eski adres (taşıma sonrası yeni adreste ilk girişte yol göstermek için). */
  LEGACY_ORIGIN?: string;
  /** Cloudflare Access (asıl adresin önündeki e-posta kodlu kapı): takım adresi ve uygulama AUD etiketi. */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Güvenlik uyarısı e-postası (Email Routing send_email bağlaması). */
  SEND_EMAIL?: { send(message: unknown): Promise<void> };
  ALERT_MAIL_TO?: string;
  ALERT_MAIL_FROM?: string;
}

export const now = () => Date.now();
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

const enc = new TextEncoder();
/** Web Crypto, ArrayBuffer tabanlı Uint8Array ister. */
const ab = (u: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(u);

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function randomToken(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(s: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Zamanlamaya dayalı karşılaştırma saldırısına karşı sabit süreli eşitlik. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function masterKey(env: Env): Promise<CryptoKey> {
  const raw = fromB64url(env.MASTER_KEY.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  if (raw.length !== 32) throw new Error('MASTER_KEY 32 bayt olmalı');
  return crypto.subtle.importKey('raw', ab(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Gizli değeri AES-256-GCM ile şifreler: "v1.<iv>.<şifreli>" (iv rastgele 12 bayt). `aad` değeri bağlar (başka alana taşınamaz). */
export async function encryptSecret(env: Env, plain: string, aad: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, await masterKey(env), enc.encode(plain));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}

export async function decryptSecret(env: Env, box: string, aad: string): Promise<string> {
  const [v, iv, ct] = box.split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('bozuk şifreli değer');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ab(fromB64url(iv)), additionalData: enc.encode(aad) }, await masterKey(env), ab(fromB64url(ct)));
  return new TextDecoder().decode(pt);
}

export function clientIp(req: Request): string {
  return req.headers.get('CF-Connecting-IP') ?? '0.0.0.0';
}

export function userAgent(req: Request): string {
  return (req.headers.get('User-Agent') ?? '').slice(0, 200);
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}
