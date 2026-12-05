import { AiError } from './types';

/**
 * Özel (OpenAI uyumlu) hizmet adresini denetler ve sadeleştirir.
 * Yalnızca https kabul edilir; anahtar şifresiz bağlantıyla gönderilmez.
 * Sonda "/chat/completions" yazılmışsa çıkarılır.
 */
export function normalizeBaseUrl(raw: string): string {
  const v = raw.trim().replace(/\s+/g, '');
  const m = /^https:\/\/([^/?#@\s]+)(\/[^?#\s]*)?$/i.exec(v);
  if (!m) throw new AiError('bad-request', 'Adres https:// ile başlamalı ve kullanıcı adı/şifre içermemeli (ör. https://api.ornek.com/v1).');
  const host = m[1].toLowerCase();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(host) || !host.includes('.')) throw new AiError('bad-request', 'Adresteki alan adı geçersiz.');
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(host)) throw new AiError('bad-request', 'Yerel ağ adresleri kullanılamaz.');
  const path = (m[2] ?? '').replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
  return `https://${host}${path}`;
}

export function hostOfBaseUrl(raw: string): string | null {
  try {
    return normalizeBaseUrl(raw).slice('https://'.length).split('/')[0];
  } catch {
    return null;
  }
}
