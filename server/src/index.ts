/**
 * Agently sunucusu (Cloudflare Worker).
 * - /giris: giriş sayfası (oturumsuz görülebilen tek sayfa)
 * - /auth/*: passkey girişi, kurtarma, oturum ve hesap yönetimi
 * - /api/*: uygulama verisi (web oturumu ya da eşleştirilmiş telefon gerekir)
 * - diğer her şey: web uygulaması dosyaları, YALNIZCA oturum açıkken
 */
import { getSession, handleAuth, handlePairClaim } from './auth';
import { LOGIN_CSP, LOGIN_CSS, LOGIN_HTML, LOGIN_JS } from './loginPage';
import { cleanup, sameOriginWrite, withSecurityHeaders } from './security';
import { json, type Env } from './util';

const text = (body: string, type: string, extra: Record<string, string> = {}) =>
  new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra } });

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  // Yalnızca beklenen yöntemler.
  if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(req.method)) return json({ error: 'Yöntem desteklenmiyor' }, 405);

  // Arama motorları hiçbir şeyi dizinlemesin.
  if (path === '/robots.txt') return text('User-agent: *\nDisallow: /\n', 'text/plain; charset=utf-8');

  if (path === '/giris') return withSecurityHeaders(text(LOGIN_HTML, 'text/html; charset=utf-8'), { csp: LOGIN_CSP, isolate: false });
  if (path === '/giris.js') return withSecurityHeaders(text(LOGIN_JS, 'text/javascript; charset=utf-8'), { csp: LOGIN_CSP, isolate: false });
  if (path === '/giris.css') return withSecurityHeaders(text(LOGIN_CSS, 'text/css; charset=utf-8'), { csp: LOGIN_CSP, isolate: false });

  // Telefon eşleştirme: tarayıcı çerezi kullanılmaz (CSRF söz konusu değil), kod tek kullanımlık ve hız sınırlı.
  if (path === '/auth/pair/claim' && req.method === 'POST') return handlePairClaim(env, req, ctx);

  // Çerezle yapılan her yazma isteği yalnızca kendi sayfamızdan gelebilir (CSRF koruması).
  const bearerOnly = !req.headers.get('Cookie') && req.headers.get('Authorization')?.startsWith('Bearer ');
  if (!bearerOnly && !sameOriginWrite(req)) return json({ error: 'İzin yok' }, 403);

  if (path.startsWith('/auth/')) return handleAuth(env, req, path, ctx);

  const session = await getSession(env, req);

  if (path.startsWith('/api/')) {
    if (!session || session.kind === 'recovery') return json({ error: 'Giriş gerekli' }, 401);
    if (path === '/api/ping') return json({ ok: true, kind: session.kind });
    return json({ error: 'Bulunamadı' }, 404);
  }

  // Web uygulaması: yalnızca tam web oturumuyla.
  if (!session || session.kind !== 'web') {
    if (req.method === 'GET' && (req.headers.get('Accept') ?? '').includes('text/html')) {
      return new Response(null, { status: 302, headers: { Location: '/giris', 'Cache-Control': 'no-store' } });
    }
    return json({ error: 'Giriş gerekli' }, 401);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Yöntem desteklenmiyor' }, 405);
  const res = await env.ASSETS.fetch(req);
  const out = new Response(res.body, res);
  // Paylaşılan önbelleklerde (vekil sunucular) saklanmasın.
  out.headers.set('Cache-Control', path.startsWith('/_expo/static/') ? 'private, max-age=31536000, immutable' : 'private, no-cache');
  return out;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    let res: Response;
    try {
      res = await route(req, env, ctx);
    } catch (e) {
      console.error('istek hatası', e instanceof Error ? e.message : 'bilinmeyen');
      res = json({ error: 'Sunucu hatası' }, 500);
    }
    // Giriş sayfası kendi CSP'sini koydu; diğerlerine uygulama CSP'si.
    return res.headers.has('Content-Security-Policy') ? res : withSecurityHeaders(res);
  },

  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(cleanup(env));
  },
} satisfies ExportedHandler<Env>;
