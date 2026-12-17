/**
 * Güvenli giriş: passkey (Face ID / Touch ID / Windows Hello / güvenlik anahtarı) + tek kullanımlık kurtarma kodları.
 * Şifre yok: çalınacak, tahmin edilecek ya da başka sitede tekrar kullanılacak bir şifre bulunmuyor.
 *
 * Akış:
 * - İlk kurulum: hiç passkey yokken, sunucuya gizli olarak yüklenen kurulum koduyla ilk passkey kaydedilir.
 *   Kayıttan sonra kurulum kodu bir daha işe yaramaz; 10 kurtarma kodu bir kez gösterilir.
 * - Giriş: passkey ile. Oturum çerezi rastgele 32 bayt; veri tabanında yalnızca SHA-256 özeti tutulur.
 * - Kurtarma: passkey'li cihaz kaybolursa bir kurtarma kodu 15 dakikalık kısıtlı oturum açar;
 *   bu oturumla yalnızca yeni passkey eklenebilir.
 * - Telefon (uygulama): tek kullanımlık eşleştirme koduyla cihaz belirteci alır (Authorization: Bearer).
 */
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { audit, rateLimit } from './security';
import { b64url, clientIp, DAY, fromB64url, HOUR, json, MIN, now, randomToken, safeEqual, sha256Hex, userAgent, type Env } from './util';

export const COOKIE = '__Host-agently';
const RP_NAME = 'Agently';
const WEB_IDLE = 30 * DAY; // 30 gün kullanılmazsa oturum düşer
const WEB_MAX = 180 * DAY; // en geç 180 günde bir yeniden giriş
const DEVICE_IDLE = 90 * DAY;
const DEVICE_MAX = 365 * DAY;
const RECOVERY_TTL = 15 * MIN;
const CHALLENGE_TTL = 5 * MIN;
const RECOVERY_COUNT = 10;

export type SessionKind = 'web' | 'device' | 'recovery';
export interface Session {
  idHash: string;
  kind: SessionKind;
  name: string | null;
  createdAt: number;
}

// ---------- yardımcılar ----------

function rp(req: Request) {
  const u = new URL(req.url);
  return { id: u.hostname, origin: u.origin, secure: u.protocol === 'https:' || u.hostname === 'localhost' };
}

/** Bu istek asıl adres dışından mı geldi? Öyleyse asıl adres (taşıma hedefi), değilse null. */
export function moveTarget(env: Env, req: Request): string | null {
  if (!env.PUBLIC_ORIGIN) return null;
  const u = new URL(req.url);
  const t = new URL(env.PUBLIC_ORIGIN);
  const local = (h: string) => h === 'localhost' || h === '127.0.0.1';
  // Bilgisayarda deneme sunucusu canlı adrese yönlendirmesin.
  if (local(u.hostname) && !local(t.hostname)) return null;
  return u.origin === t.origin ? null : t.origin;
}

function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get('Cookie');
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function sessionCookie(token: string, maxAgeMs: number): string {
  return `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAgeMs / 1000)}`;
}

export const clearCookie = `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;

async function credentialCount(env: Env): Promise<number> {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM credentials').first<{ n: number }>();
  return r?.n ?? 0;
}

async function newSession(env: Env, req: Request, kind: SessionKind, name: string | null): Promise<{ token: string; ttl: number }> {
  const token = randomToken(32);
  const t = now();
  const ttl = kind === 'recovery' ? RECOVERY_TTL : kind === 'device' ? DEVICE_IDLE : WEB_IDLE;
  await env.DB.prepare('INSERT INTO sessions (id_hash, kind, name, created_at, last_seen_at, expires_at, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(await sha256Hex(token), kind, name, t, t, t + ttl, clientIp(req), userAgent(req))
    .run();
  return { token, ttl };
}

async function saveChallenge(env: Env, challenge: string, kind: string): Promise<string> {
  const id = randomToken(16);
  await env.DB.prepare('INSERT INTO challenges (id, challenge, kind, expires_at) VALUES (?, ?, ?, ?)').bind(id, challenge, kind, now() + CHALLENGE_TTL).run();
  return id;
}

/** Meydan okumayı tek seferlik tüketir (tekrar oynatmaya karşı silinir). */
async function takeChallenge(env: Env, id: unknown, kind: string): Promise<string | null> {
  if (typeof id !== 'string' || id.length > 64) return null;
  const row = await env.DB.prepare('DELETE FROM challenges WHERE id = ? AND kind = ? RETURNING challenge, expires_at').bind(id, kind).first<{ challenge: string; expires_at: number }>();
  if (!row || row.expires_at < now()) return null;
  return row.challenge;
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get('Content-Length') ?? 0);
  if (len > 64_000) throw new Error('too large');
  const text = await req.text();
  if (text.length > 64_000) throw new Error('too large');
  const v = text ? JSON.parse(text) : {};
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

function cleanName(v: unknown, fallback: string): string {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) : '';
  return s || fallback;
}

function deny(status = 403, error = 'İzin yok') {
  return json({ error }, status);
}

const tooMany = () => json({ error: 'Çok fazla deneme. Biraz sonra tekrar deneyin.' }, 429, { 'Retry-After': '600' });

/** Kurtarma kodu biçimi: XXXX-XXXX-XXXX (karışan harfler yok). */
function newRecoveryCode(): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let s = '';
  for (let i = 0; i < 12; i++) s += abc[bytes[i] % abc.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

const normalizeCode = (v: unknown) => (typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : '');

async function issueRecoveryCodes(env: Env): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_COUNT }, newRecoveryCode);
  const t = now();
  const stmts = [env.DB.prepare('DELETE FROM recovery_codes')];
  for (const c of codes) stmts.push(env.DB.prepare('INSERT INTO recovery_codes (hash, created_at) VALUES (?, ?)').bind(await sha256Hex('rc:' + normalizeCode(c)), t));
  await env.DB.batch(stmts);
  return codes;
}

// ---------- oturum doğrulama (her istekte) ----------

/** İstekteki oturumu bulur; kayan süreyi uzatır. Bulunamazsa null. */
export async function getSession(env: Env, req: Request): Promise<Session | null> {
  let token = readCookie(req, COOKIE);
  const authz = req.headers.get('Authorization');
  if (!token && authz?.startsWith('Bearer ')) token = authz.slice(7).trim();
  if (!token || token.length < 40 || token.length > 60) return null;
  const idHash = await sha256Hex(token);
  const row = await env.DB.prepare('SELECT kind, name, created_at, last_seen_at, expires_at FROM sessions WHERE id_hash = ?')
    .bind(idHash)
    .first<{ kind: SessionKind; name: string | null; created_at: number; last_seen_at: number; expires_at: number }>();
  const t = now();
  if (!row || row.expires_at < t) return null;
  if (row.kind !== 'recovery' && t - row.last_seen_at > HOUR) {
    const idle = row.kind === 'device' ? DEVICE_IDLE : WEB_IDLE;
    const max = row.kind === 'device' ? DEVICE_MAX : WEB_MAX;
    await env.DB.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ?, ip = ? WHERE id_hash = ?')
      .bind(t, Math.min(t + idle, row.created_at + max), clientIp(req), idHash)
      .run();
  }
  return { idHash, kind: row.kind, name: row.name, createdAt: row.created_at };
}

// ---------- uç noktalar ----------

export async function handleAuth(env: Env, req: Request, path: string, ctx: ExecutionContext): Promise<Response> {
  const ip = clientIp(req);
  const { id: rpID, origin } = rp(req);
  let body: Record<string, unknown> = {};
  if (req.method === 'POST') {
    try {
      body = await readBody(req);
    } catch {
      return json({ error: 'Geçersiz istek' }, 400);
    }
  } else if (path !== '/auth/status') {
    return json({ error: 'Yöntem desteklenmiyor' }, 405);
  }

  // Durum: giriş ekranı neyi göstereceğine karar verir.
  if (path === '/auth/status') {
    const s = await getSession(env, req);
    return json({ setupNeeded: (await credentialCount(env)) === 0, loggedIn: !!s && s.kind !== 'recovery', recovery: s?.kind === 'recovery', moveTo: moveTarget(env, req), legacy: env.LEGACY_ORIGIN ?? null });
  }

  // --- İlk kurulum: kurulum kodu → ilk passkey ---
  if (path === '/auth/setup/begin') {
    if (!(await rateLimit(env, `setup:${ip}`, 5, HOUR)) || !(await rateLimit(env, 'setup:all', 20, DAY))) return tooMany();
    if ((await credentialCount(env)) > 0) return deny(403, 'Kurulum zaten yapılmış. Passkey ile giriş yapın.');
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!env.SETUP_CODE_HASH || !code || !safeEqual(await sha256Hex(code), env.SETUP_CODE_HASH.toLowerCase())) {
      ctx.waitUntil(audit(env, req, 'setup_failed'));
      return deny(403, 'Kurulum kodu yanlış.');
    }
    return registrationOptions(env, rpID, 'setup');
  }

  // --- Oturum açıkken (ya da kurtarma oturumuyla) yeni passkey ---
  if (path === '/auth/register/begin') {
    const s = await getSession(env, req);
    if (!s || s.kind === 'device') return deny(401, 'Giriş gerekli');
    if (!(await rateLimit(env, `reg:${ip}`, 10, HOUR))) return tooMany();
    return registrationOptions(env, rpID, 'register');
  }

  if (path === '/auth/register/finish') {
    const kind = body.mode === 'setup' ? 'setup' : 'register';
    if (!(await rateLimit(env, `regf:${ip}`, 10, HOUR))) return tooMany();
    const s = kind === 'register' ? await getSession(env, req) : null;
    if (kind === 'register' && (!s || s.kind === 'device')) return deny(401, 'Giriş gerekli');
    if (kind === 'setup' && (await credentialCount(env)) > 0) return deny(403, 'Kurulum zaten yapılmış.');
    const challenge = await takeChallenge(env, body.challengeId, kind);
    if (!challenge) return json({ error: 'Süre doldu, tekrar deneyin.' }, 400);
    let v;
    try {
      v = await verifyRegistrationResponse({
        response: body.response as RegistrationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      });
    } catch {
      v = null;
    }
    if (!v?.verified) {
      ctx.waitUntil(audit(env, req, 'register_failed', kind));
      return json({ error: 'Passkey doğrulanamadı.' }, 400);
    }
    const c = v.registrationInfo.credential;
    const name = cleanName(body.name, 'Passkey');
    await env.DB.prepare('INSERT INTO credentials (id, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(c.id, b64url(c.publicKey), c.counter, JSON.stringify(c.transports ?? []), name, now())
      .run();
    ctx.waitUntil(audit(env, req, kind === 'setup' ? 'setup_done' : 'passkey_added', name));
    const headers: Record<string, string> = {};
    let recoveryCodes: string[] | undefined;
    if (kind === 'setup' || s?.kind === 'recovery') {
      // Kurulumda ve kurtarmadan sonra: tam oturum + (kurulumda) kurtarma kodları.
      if (kind === 'setup') recoveryCodes = await issueRecoveryCodes(env);
      if (s?.kind === 'recovery') await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(s.idHash).run();
      const ns = await newSession(env, req, 'web', null);
      headers['Set-Cookie'] = sessionCookie(ns.token, WEB_MAX);
    }
    return json({ ok: true, recoveryCodes }, 200, headers);
  }

  // --- Giriş ---
  if (path === '/auth/login/begin') {
    if (!(await rateLimit(env, `login:${ip}`, 30, 10 * MIN))) return tooMany();
    const opts = await generateAuthenticationOptions({ rpID, userVerification: 'required', timeout: CHALLENGE_TTL });
    const challengeId = await saveChallenge(env, opts.challenge, 'login');
    return json({ challengeId, options: opts });
  }

  if (path === '/auth/login/finish') {
    if (!(await rateLimit(env, `loginf:${ip}`, 20, 10 * MIN)) || !(await rateLimit(env, 'loginf:all', 300, HOUR))) return tooMany();
    const challenge = await takeChallenge(env, body.challengeId, 'login');
    if (!challenge) return json({ error: 'Süre doldu, tekrar deneyin.' }, 400);
    const resp = body.response as AuthenticationResponseJSON | undefined;
    const credId = typeof resp?.id === 'string' ? resp.id : '';
    const cred = credId
      ? await env.DB.prepare('SELECT id, public_key, counter, transports, name FROM credentials WHERE id = ?')
          .bind(credId)
          .first<{ id: string; public_key: string; counter: number; transports: string | null; name: string }>()
      : null;
    let v;
    try {
      v = cred
        ? await verifyAuthenticationResponse({
            response: resp!,
            expectedChallenge: challenge,
            expectedOrigin: origin,
            expectedRPID: rpID,
            requireUserVerification: true,
            credential: { id: cred.id, publicKey: new Uint8Array(fromB64url(cred.public_key)), counter: cred.counter, transports: cred.transports ? JSON.parse(cred.transports) : undefined },
          })
        : null;
    } catch {
      v = null;
    }
    if (!v?.verified || !cred) {
      ctx.waitUntil(audit(env, req, 'login_failed'));
      return json({ error: 'Giriş doğrulanamadı.' }, 401);
    }
    await env.DB.prepare('UPDATE credentials SET counter = ?, last_used_at = ? WHERE id = ?').bind(v.authenticationInfo.newCounter, now(), cred.id).run();
    const ns = await newSession(env, req, 'web', null);
    ctx.waitUntil(audit(env, req, 'login', cred.name));
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(ns.token, WEB_MAX) });
  }

  // --- Kurtarma kodu: 15 dakikalık, yalnızca yeni passkey ekleyebilen oturum ---
  if (path === '/auth/recovery') {
    if (!(await rateLimit(env, `rec:${ip}`, 5, HOUR)) || !(await rateLimit(env, 'rec:all', 15, DAY))) return tooMany();
    const code = normalizeCode(body.code);
    const row =
      code.length === 12
        ? await env.DB.prepare('UPDATE recovery_codes SET used_at = ? WHERE hash = ? AND used_at IS NULL RETURNING hash').bind(now(), await sha256Hex('rc:' + code)).first()
        : null;
    if (!row) {
      ctx.waitUntil(audit(env, req, 'recovery_failed'));
      return deny(403, 'Kurtarma kodu yanlış ya da kullanılmış.');
    }
    const ns = await newSession(env, req, 'recovery', null);
    ctx.waitUntil(audit(env, req, 'recovery_used'));
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(ns.token, RECOVERY_TTL) });
  }

  // --- Adres taşıma: eski adreste açılan tek kullanımlık bağlantı, yeni adreste 15 dakikalık
  //     "yalnızca passkey ekle" oturumu açar (passkey'ler alan adına bağlıdır, taşınamaz). ---
  if (path === '/auth/move/claim') {
    if (!(await rateLimit(env, `move:${ip}`, 10, HOUR))) return tooMany();
    if (moveTarget(env, req) !== null) return deny(403, 'Bu işlem yalnızca yeni adreste yapılabilir.');
    const token = typeof body.token === 'string' ? body.token : '';
    const row = /^[A-Za-z0-9_-]{30,80}$/.test(token)
      ? await env.DB.prepare("DELETE FROM challenges WHERE id = ? AND kind = 'move' RETURNING expires_at").bind(await sha256Hex('move:' + token)).first<{ expires_at: number }>()
      : null;
    if (!row || row.expires_at < now()) {
      ctx.waitUntil(audit(env, req, 'move_failed'));
      return deny(403, 'Taşıma bağlantısının süresi dolmuş. Eski adreste yeniden giriş yapın.');
    }
    const ns = await newSession(env, req, 'recovery', null);
    ctx.waitUntil(audit(env, req, 'move_claimed'));
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(ns.token, RECOVERY_TTL) });
  }

  // --- Buradan sonrası tam oturum ister ---
  const s = await getSession(env, req);
  if (path === '/auth/logout') {
    if (s) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(s.idHash).run();
    if (s) ctx.waitUntil(audit(env, req, 'logout'));
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
  }
  if (!s || s.kind !== 'web') return deny(401, 'Giriş gerekli');
  return handleAccount(env, req, path, body, s, ctx);
}

async function registrationOptions(env: Env, rpID: string, kind: 'setup' | 'register'): Promise<Response> {
  const existing = await env.DB.prepare('SELECT id, transports FROM credentials').all<{ id: string; transports: string | null }>();
  const opts = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: 'agently',
    userDisplayName: 'Agently',
    userID: new TextEncoder().encode('agently-owner'),
    attestationType: 'none',
    timeout: CHALLENGE_TTL,
    excludeCredentials: existing.results.map((r) => ({ id: r.id, transports: r.transports ? JSON.parse(r.transports) : undefined })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  const challengeId = await saveChallenge(env, opts.challenge, kind);
  return json({ challengeId, options: opts, mode: kind });
}

/** Hesap ve güvenlik yönetimi (passkey'ler, oturumlar, kurtarma kodları, telefon eşleştirme, güvenlik kaydı). */
async function handleAccount(env: Env, req: Request, path: string, body: Record<string, unknown>, s: Session, ctx: ExecutionContext): Promise<Response> {
  if (path === '/auth/account') {
    const [creds, sessions, codes, log] = await Promise.all([
      env.DB.prepare('SELECT id, name, created_at, last_used_at FROM credentials ORDER BY created_at').all(),
      env.DB.prepare('SELECT id_hash, kind, name, created_at, last_seen_at, ip, ua FROM sessions WHERE expires_at > ? ORDER BY last_seen_at DESC').bind(now()).all<{ id_hash: string }>(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE used_at IS NULL').first<{ n: number }>(),
      env.DB.prepare('SELECT at, event, ip, detail FROM audit_log ORDER BY at DESC LIMIT 50').all(),
    ]);
    return json({
      credentials: creds.results,
      sessions: sessions.results.map((r) => ({ ...r, id: r.id_hash.slice(0, 16), id_hash: undefined, current: r.id_hash === s.idHash })),
      recoveryCodesLeft: codes?.n ?? 0,
      log: log.results,
    });
  }
  if (path === '/auth/passkey/delete') {
    if ((await credentialCount(env)) <= 1) return json({ error: 'Son passkey silinemez. Önce yenisini ekleyin.' }, 400);
    const r = await env.DB.prepare('DELETE FROM credentials WHERE id = ? RETURNING name').bind(String(body.id ?? '')).first<{ name: string }>();
    if (r) ctx.waitUntil(audit(env, req, 'passkey_deleted', r.name));
    return json({ ok: !!r });
  }
  if (path === '/auth/session/revoke') {
    const prefix = String(body.id ?? '');
    if (!/^[0-9a-f]{16}$/.test(prefix)) return json({ error: 'Geçersiz' }, 400);
    await env.DB.prepare("DELETE FROM sessions WHERE substr(id_hash, 1, 16) = ? AND id_hash != ?").bind(prefix, s.idHash).run();
    ctx.waitUntil(audit(env, req, 'session_revoked'));
    return json({ ok: true });
  }
  if (path === '/auth/logout-all') {
    await env.DB.prepare('DELETE FROM sessions WHERE id_hash != ?').bind(s.idHash).run();
    ctx.waitUntil(audit(env, req, 'logout_all'));
    return json({ ok: true });
  }
  if (path === '/auth/recovery/regenerate') {
    const codes = await issueRecoveryCodes(env);
    ctx.waitUntil(audit(env, req, 'recovery_regenerated'));
    return json({ recoveryCodes: codes });
  }
  // Adres taşıma: eski adreste giriş yapmış kişiye yeni adres için 2 dakikalık tek kullanımlık bağlantı.
  if (path === '/auth/move/create') {
    const target = moveTarget(env, req);
    if (!target) return json({ error: 'Zaten yeni adrestesiniz.' }, 400);
    const token = randomToken();
    await env.DB.prepare('INSERT INTO challenges (id, challenge, kind, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256Hex('move:' + token), '-', 'move', now() + 2 * MIN).run();
    ctx.waitUntil(audit(env, req, 'move_created', target));
    // Belirteç adresin # kısmında: sunucu kayıtlarına ve Referer'a düşmez.
    return json({ url: `${target}/giris#tasi=${token}` });
  }
  // Telefon eşleştirme: web'de 10 dakikalık tek kullanımlık kod üretilir, telefon onu cihaz belirteciyle değiştirir.
  if (path === '/auth/pair/create') {
    const code = newRecoveryCode();
    await env.DB.prepare('INSERT INTO challenges (id, challenge, kind, expires_at) VALUES (?, ?, ?, ?)')
      .bind(await sha256Hex('pair:' + normalizeCode(code)), cleanName(body.name, 'Telefon'), 'pair', now() + 10 * MIN)
      .run();
    ctx.waitUntil(audit(env, req, 'pair_code_created'));
    // Telefon uygulaması Access'siz eski adresi kullanır (asıl adres e-posta koduyla korunuyor).
    return json({ code, expiresInSec: 600, host: new URL(env.LEGACY_ORIGIN ?? req.url).host });
  }
  return json({ error: 'Bulunamadı' }, 404);
}

/** Telefon: eşleştirme kodunu cihaz belirteciyle değiştirir (oturum gerekmez, kod tek kullanımlık). */
export async function handlePairClaim(env: Env, req: Request, ctx: ExecutionContext): Promise<Response> {
  const ip = clientIp(req);
  if (!(await rateLimit(env, `pair:${ip}`, 10, HOUR))) return tooMany();
  let body: Record<string, unknown>;
  try {
    body = await readBody(req);
  } catch {
    return json({ error: 'Geçersiz istek' }, 400);
  }
  const code = normalizeCode(body.code);
  if (code.length !== 12) return deny(403, 'Kod yanlış ya da süresi dolmuş.');
  const row = await env.DB.prepare("DELETE FROM challenges WHERE id = ? AND kind = 'pair' RETURNING challenge, expires_at")
    .bind(await sha256Hex('pair:' + code))
    .first<{ challenge: string; expires_at: number }>();
  if (!row || row.expires_at < now()) {
    ctx.waitUntil(audit(env, req, 'pair_failed'));
    return deny(403, 'Kod yanlış ya da süresi dolmuş.');
  }
  const ns = await newSession(env, req, 'device', row.challenge);
  ctx.waitUntil(audit(env, req, 'device_paired', row.challenge));
  return json({ token: ns.token });
}
