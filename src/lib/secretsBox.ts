import { gcm } from '@noble/ciphers/aes';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { strFromU8, strToU8 } from 'fflate';

/**
 * Yedekteki anahtarlar (yapay zekâ, sosyal medya) kullanıcının belirlediği parolayla şifrelenir:
 * PBKDF2-SHA256 (parola → 256 bit anahtar) + AES-256-GCM (şifreleme + bütünlük). Parola dosyada yoktur;
 * parola bilinmeden dosyadaki anahtarlar okunamaz, değiştirilmiş bir dosya da açılmaz.
 */

export interface SecretsBox {
  v: 1;
  kdf: 'pbkdf2-sha256';
  iter: number;
  salt: string;
  iv: string;
  data: string;
}

/** Yedeğe giren gizli bilgiler: anahtar deposu kayıtları ve onlara bağlı cihaz ayarları (ör. Facebook sayfası). */
export interface SecretsPayload {
  keys: Record<string, string>;
  settings: Record<string, string>;
}

export const PBKDF2_ITER = 150_000;
export const MIN_PASSWORD = 8;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toB64(u: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u.length; i += 3) {
    const n = (u[i] << 16) | ((u[i + 1] ?? 0) << 8) | (u[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < u.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < u.length ? B64[n & 63] : '=');
  }
  return s;
}

export function fromB64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

const derive = (password: string, salt: Uint8Array, iter: number) => pbkdf2(sha256, strToU8(password.normalize('NFC')), salt, { c: iter, dkLen: 32 });

/** `random(n)`: güvenli rastgele bayt üreticisi (telefonda expo-crypto, testte node:crypto). */
export function sealSecrets(payload: SecretsPayload, password: string, random: (n: number) => Uint8Array, iter = PBKDF2_ITER): SecretsBox {
  if (password.length < MIN_PASSWORD) throw new Error(`Parola en az ${MIN_PASSWORD} karakter olmalı.`);
  const salt = random(16);
  const iv = random(12);
  const data = gcm(derive(password, salt, iter), iv).encrypt(strToU8(JSON.stringify(payload)));
  return { v: 1, kdf: 'pbkdf2-sha256', iter, salt: toB64(salt), iv: toB64(iv), data: toB64(data) };
}

export function isSecretsBox(x: unknown): x is SecretsBox {
  const b = x as Partial<SecretsBox> | null;
  return !!b && b.v === 1 && b.kdf === 'pbkdf2-sha256' && typeof b.iter === 'number' && b.iter >= 10_000 && b.iter <= 5_000_000 && typeof b.salt === 'string' && typeof b.iv === 'string' && typeof b.data === 'string';
}

/** Yanlış parolada ya da bozuk dosyada hata verir. */
export function openSecrets(box: SecretsBox, password: string): SecretsPayload {
  let plain: Uint8Array;
  try {
    plain = gcm(derive(password, fromB64(box.salt), box.iter), fromB64(box.iv)).decrypt(fromB64(box.data));
  } catch {
    throw new Error('Parola yanlış ya da yedek dosyası bozuk.');
  }
  const p = JSON.parse(strFromU8(plain)) as Partial<SecretsPayload>;
  const pick = (o: unknown) =>
    Object.fromEntries(Object.entries(o && typeof o === 'object' ? (o as Record<string, unknown>) : {}).filter(([k, v]) => /^[\w.-]{1,80}$/.test(k) && typeof v === 'string')) as Record<string, string>;
  return { keys: pick(p.keys), settings: pick(p.settings) };
}
