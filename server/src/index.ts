import { moveMediaCron } from './media';

const MOVE_CRON = '2-57/5 * * * *';
/**
 * Agently sunucusu (Cloudflare Worker).
 * - /giris: giriş sayfası (oturumsuz görülebilen tek sayfa)
 * - /auth/*: passkey girişi, kurtarma, oturum ve hesap yönetimi
 * - /api/*: uygulama verisi (web oturumu ya da eşleştirilmiş telefon gerekir)
 * - diğer her şey: web uygulaması dosyaları, YALNIZCA oturum açıkken
 */
import { ACCESS_HEADER, accessVerifier } from './access';
import { getSession, handleAuth, handlePairClaim, moveTarget } from './auth';
import { LOGIN_CSP, LOGIN_CSS, LOGIN_HTML, LOGIN_JS } from './loginPage';
import { mirrorInstagram } from './automation';
import { linkedinCron } from './linkedin';
import { productionCron } from './production';
import { pushCron } from './push';
import { backupCron } from './backup';
import { healthCron } from './health';
import { audit, cleanup, sameOriginWrite, withSecurityHeaders } from './security';
import { handleApi } from './api';
import { serveAsset3d, serveStatic } from './static';
import { json, type Env } from './util';

const text = (body: string, type: string, extra: Record<string, string> = {}) =>
  new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra } });

const LEGACY_ALLOWED = new Set(['/auth/status', '/auth/setup/begin', '/auth/login/begin', '/auth/login/finish', '/auth/recovery', '/auth/register/begin', '/auth/register/finish', '/auth/move/create', '/auth/logout']);

const PUBLIC_FILES = /^\/(manifest\.webmanifest|sw\.js|favicon\.ico|icons\/(icon-192|icon-512|maskable-512|apple-touch-icon)\.png)$/;

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  // Yalnızca beklenen yöntemler.
  if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(req.method)) return json({ error: 'Yöntem desteklenmiyor' }, 405);

  // Asıl adres Cloudflare Access arkasında: e-posta koduyla geçilmemiş istek veriye ulaşamaz.
  // Access kenarda zaten durdurur; imza burada da doğrulanır (WEO paneli ile aynı).
  const verify = accessVerifier(env);
  if (verify && env.PUBLIC_ORIGIN && url.origin === new URL(env.PUBLIC_ORIGIN).origin) {
    const token = req.headers.get(ACCESS_HEADER);
    try {
      if (!token) throw new Error('no token');
      await verify(token);
    } catch {
      ctx.waitUntil(audit(env, req, 'access_denied'));
      return new Response('Erişim yok.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  }

  // Arama motorları hiçbir şeyi dizinlemesin.
  if (path === '/robots.txt') return text('User-agent: *\nDisallow: /\n', 'text/plain; charset=utf-8');

  if (path === '/giris') return withSecurityHeaders(text(LOGIN_HTML, 'text/html; charset=utf-8'), { csp: LOGIN_CSP, isolate: false });
  if (path === '/giris.js') return withSecurityHeaders(text(LOGIN_JS, 'text/javascript; charset=utf-8'), { csp: LOGIN_CSP, isolate: false });
  if (path === '/giris.css') return withSecurityHeaders(text(LOGIN_CSS, 'text/css; charset=utf-8'), { csp: LOGIN_CSP, isolate: false });

  // Ana ekran uygulaması dosyaları: tarayıcı bunları çerezsiz ister (manifest) ya da giriş sayfasında gerekir; gizli bilgi içermez.
  if (req.method === 'GET' && PUBLIC_FILES.test(path)) return serveStatic(env, req, path);

  // Telefon eşleştirme: tarayıcı çerezi kullanılmaz (CSRF söz konusu değil), kod tek kullanımlık ve hız sınırlı.
  if (path === '/auth/pair/claim' && req.method === 'POST') return handlePairClaim(env, req, ctx);

  // Çerezle yapılan her yazma isteği yalnızca kendi sayfamızdan gelebilir (CSRF koruması).
  const bearerOnly = !req.headers.get('Cookie') && req.headers.get('Authorization')?.startsWith('Bearer ');
  if (!bearerOnly && !sameOriginWrite(req)) return json({ error: 'İzin yok' }, 403);

  // Eski adres (Access yok): yalnızca telefon uygulaması (cihaz belirteci) ve yeni adrese taşıma için giriş.
  // Tarayıcı oturumuyla veri, hesap ayarı ya da telefon eşleştirmesi yapılamaz.
  if (moveTarget(env, req) && !bearerOnly && !LEGACY_ALLOWED.has(path)) {
    if (req.method === 'GET' && (req.headers.get('Accept') ?? '').includes('text/html')) {
      return new Response(null, { status: 302, headers: { Location: '/giris', 'Cache-Control': 'no-store' } });
    }
    return json({ error: `Bu adres yalnızca telefon uygulaması içindir. ${env.PUBLIC_ORIGIN ?? ''} adresini kullanın.` }, 403);
  }

  if (path.startsWith('/auth/')) return handleAuth(env, req, path, ctx);

  const session = await getSession(env, req);

  if (path.startsWith('/api/')) {
    if (!session || session.kind === 'recovery') return json({ error: 'Giriş gerekli' }, 401);
    return (await handleApi(env, req, path, session)) ?? json({ error: 'Bulunamadı' }, 404);
  }

  // Eski adreste açılan sayfalar giriş sayfasına gider; giriş sayfası kişiyi yeni adrese taşır.
  if (req.method === 'GET' && moveTarget(env, req) && (req.headers.get('Accept') ?? '').includes('text/html')) {
    return new Response(null, { status: 302, headers: { Location: '/giris', 'Cache-Control': 'no-store' } });
  }

  // Web uygulaması: yalnızca tam web oturumuyla.
  if (!session || session.kind !== 'web') {
    if (req.method === 'GET' && (req.headers.get('Accept') ?? '').includes('text/html')) {
      return new Response(null, { status: 302, headers: { Location: '/giris', 'Cache-Control': 'no-store' } });
    }
    return json({ error: 'Giriş gerekli' }, 401);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Yöntem desteklenmiyor' }, 405);
  if (path.startsWith('/deneyim/')) return serveAsset3d(env, req, path);
  return serveStatic(env, req, path);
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

  async scheduled(ev: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    // Görsel taşıma ayrı zamanlayıcıda: işlemci sınırına takılırsa paylaşım işlerini durdurmasın.
    if (ev.cron === MOVE_CRON) {
      ctx.waitUntil(moveMediaCron(env, 6_000_000).catch((e) => console.error('görsel taşıma', e instanceof Error ? e.message : 'hata')));
      return;
    }
    ctx.waitUntil(cleanup(env));
    ctx.waitUntil(healthCron(env).catch(() => {}));
    // Önce Instagram aktarımı (sonucu bildirimlere yansısın), sonra bildirimler; yedek ayrı.
    ctx.waitUntil(
      mirrorInstagram(env)
        .catch((e) => console.error('instagram aktarımı', e instanceof Error ? e.message : 'hata'))
        .then(() => pushCron(env, env.PUBLIC_ORIGIN ?? 'https://agently.elibollarsigorta.net'))
        .catch((e) => console.error('bildirimler', e instanceof Error ? e.message : 'hata')),
    );
    ctx.waitUntil(linkedinCron(env).catch((e) => console.error('linkedin', e instanceof Error ? e.message : 'hata')));
    ctx.waitUntil(productionCron(env).catch((e) => console.error('üretim', e instanceof Error ? e.message : 'hata')));
    ctx.waitUntil(backupCron(env).catch((e) => console.error('yedek', e instanceof Error ? e.message : 'hata')));
  },
} satisfies ExportedHandler<Env>;
