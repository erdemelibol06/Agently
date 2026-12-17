/** Güvenlik başlıkları, istek kaynağı denetimi, hız sınırı, güvenlik kaydı. */
import { securityEvent } from './loginAlerts';
import { clientIp, now, userAgent, type Env } from './util';

/** Uygulama sayfaları için içerik güvenlik politikası: yalnızca kendi alan adından betik; dış bağlantılar sunucu üzerinden. */
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function withSecurityHeaders(res: Response, opts: { csp?: string; isolate?: boolean } = {}): Response {
  const r = new Response(res.body, res);
  const h = r.headers;
  h.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  h.set('Content-Security-Policy', opts.csp ?? APP_CSP);
  if (opts.isolate !== false) {
    // Tarayıcıdaki SQLite (wasm) SharedArrayBuffer ister.
    h.set('Cross-Origin-Opener-Policy', 'same-origin');
    h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  }
  return r;
}

/**
 * Durum değiştiren istekler (POST/PUT/DELETE) yalnızca kendi sayfamızdan gelebilir:
 * Origin aynı olmalı ve özel başlık bulunmalı (başka site bu başlığı izinsiz gönderemez). CSRF'ye karşı.
 */
export function sameOriginWrite(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const url = new URL(req.url);
  const origin = req.headers.get('Origin');
  if (origin !== url.origin) return false;
  return req.headers.get('X-Agently') === '1';
}

/** Basit sabit pencere hız sınırı (D1). true: izin verildi. */
export async function rateLimit(env: Env, key: string, max: number, windowMs: number): Promise<boolean> {
  const t = now();
  const row = await env.DB.prepare('SELECT count, window_start FROM rate_limits WHERE key = ?').bind(key).first<{ count: number; window_start: number }>();
  if (!row || t - row.window_start > windowMs) {
    await env.DB.prepare('INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start')
      .bind(key, t)
      .run();
    return true;
  }
  if (row.count >= max) return false;
  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
  return true;
}

export async function audit(env: Env, req: Request | null, event: string, detail?: string): Promise<void> {
  await env.DB.prepare('INSERT INTO audit_log (at, event, ip, ua, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(now(), event, req ? clientIp(req) : null, req ? userAgent(req) : null, detail ?? null)
    .run();
  // Yeni cihaz, kurtarma kodu, başarısız denemeler... → bildirim + e-posta.
  await securityEvent(env, req, event, detail).catch(() => {});
}

/** Eski kayıtları temizler (cron). */
export async function cleanup(env: Env): Promise<void> {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM challenges WHERE expires_at < ?').bind(t),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(t),
    env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(t - 2 * 86_400_000),
    env.DB.prepare('DELETE FROM audit_log WHERE at < ?').bind(t - 365 * 86_400_000),
  ]);
}
