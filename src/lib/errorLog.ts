/**
 * Hata kaydı: uygulamada beklenmeyen bir hata olunca sunucuya kısa bir kayıt gönderilir (Durum ekranında görünür).
 * Anahtar benzeri değerler çıkarılır; aynı hata dakikada bir kez gönderilir. Sunucu yoksa hiçbir şey yapılmaz.
 */
import { scrub } from './health';

let target: { base: string; token: string | null } | null = null;
let device = 'Uygulama';
const recent = new Map<string, number>();

export function setErrorTarget(t: { base: string; token: string | null } | null, name: string) {
  target = t;
  device = name;
}

export function reportError(place: string, err: unknown): void {
  if (!target) return;
  const raw = err instanceof Error ? `${err.name !== 'Error' ? err.name + ': ' : ''}${err.message}` : String(err);
  const message = scrub(raw).slice(0, 500);
  if (!message || /AbortError|Network request failed|Load failed|Failed to fetch/i.test(message)) return;
  const key = place + message;
  const t = Date.now();
  if ((recent.get(key) ?? 0) > t - 60_000) return;
  recent.set(key, t);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (target.token) headers.Authorization = `Bearer ${target.token}`;
  fetch(`${target.base}/api/log`, { method: 'POST', headers, body: JSON.stringify({ message, place: `${device} · ${place}` }) }).catch(() => {});
}
