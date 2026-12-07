import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, getSocialAccounts, replaceSocialAccounts, setSetting, type SocialAccount } from '@/db/repositories';
import { oauth1Header, type OAuth1Keys } from '@/lib/social/oauth1';
import { normalizeHandle, platformLabel, type PlatformId } from '@/lib/social/platforms';
import { getSecret, setSecret } from '@/lib/secrets';

/**
 * Sosyal medya hesapları: her platformun hesap adresi (social_accounts tablosu) ve X ile LinkedIn bağlantıları.
 * Anahtarlar yalnızca iPhone'un güvenli deposunda (Keychain) tutulur; arada sunucu yoktur.
 */

/* ---------- Hesap adresleri ---------- */

export async function getHandle(db: SQLiteDatabase, id: PlatformId): Promise<string> {
  return (await getSocialAccounts(db)).find((a) => a.platform === id)?.value ?? '';
}

/** Yalnızca bu platformun satırı değişir; diğer hesaplar (YouTube ve eklenen diğerleri dahil) yerinde kalır. */
export async function setHandle(db: SQLiteDatabase, id: PlatformId, raw: string): Promise<string> {
  const value = normalizeHandle(id, raw);
  const rows = await getSocialAccounts(db);
  const next: SocialAccount[] = [];
  let placed = false;
  for (const r of rows) {
    if (r.platform === id) {
      if (!placed && value) next.push({ platform: id, label: platformLabel(id), value });
      placed = true;
    } else next.push({ platform: r.platform, label: r.label, value: r.value });
  }
  if (!placed && value) next.push({ platform: id, label: platformLabel(id), value });
  await replaceSocialAccounts(db, next);
  return value;
}

export interface Connection {
  /** Görünen ad (ör. @kullanici ya da kişi adı). */
  name: string;
  connectedAt: string;
}

async function readConn(db: SQLiteDatabase, key: string): Promise<Connection | null> {
  try {
    const raw = await getSetting(db, key);
    const j = raw ? JSON.parse(raw) : null;
    return j && typeof j.name === 'string' && typeof j.connectedAt === 'string' ? j : null;
  } catch {
    return null;
  }
}

async function writeConn(db: SQLiteDatabase, key: string, c: Connection | null): Promise<void> {
  await setSetting(db, key, c ? JSON.stringify(c) : '');
}

async function getJson(url: string, headers: Record<string, string>): Promise<{ status: number; body: Record<string, unknown> | null }> {
  let res: Response;
  try {
    res = await fetch(url, { headers });
  } catch {
    throw new Error('İnternete bağlanılamadı. Bağlantınızı kontrol edip yeniden deneyin.');
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, body };
}

/* ---------- X ---------- */

const X_KEY = 'social_x';
const X_FIELDS = ['consumerKey', 'consumerSecret', 'token', 'tokenSecret'] as const;
const X_ME = 'https://api.x.com/2/users/me';

export const getXConnection = (db: SQLiteDatabase) => readConn(db, X_KEY);

async function xKeys(): Promise<OAuth1Keys | null> {
  const vals = await Promise.all(X_FIELDS.map((f) => getSecret(`x_${f}`)));
  return vals.every(Boolean) ? { consumerKey: vals[0]!, consumerSecret: vals[1]!, token: vals[2]!, tokenSecret: vals[3]! } : null;
}

function nonce(): string {
  let s = '';
  for (let i = 0; i < 32; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)];
  return s;
}

async function xWhoAmI(keys: OAuth1Keys): Promise<string> {
  const auth = oauth1Header('GET', X_ME, {}, keys, nonce(), Math.floor(Date.now() / 1000));
  const { status, body } = await getJson(X_ME, { Authorization: auth });
  const data = body?.data as { username?: string } | undefined;
  if (status === 200 && data?.username) return `@${data.username}`;
  if (status === 401) throw new Error('Anahtarlar kabul edilmedi. Dört anahtarı da aynı uygulamadan, eksiksiz kopyaladığınızdan emin olun; Access Token\'ı izinleri değiştirdikten sonra yeniden oluşturun.');
  if (status === 403) throw new Error('X bu isteğe izin vermedi. Geliştirici hesabınızın planı API erişimini kapsamıyor olabilir ya da uygulama bir projeye bağlı değil.');
  if (status === 429) throw new Error('X istek sınırına ulaşıldı. Bir süre sonra yeniden deneyin.');
  throw new Error(`X yanıt vermedi (kod ${status}).`);
}

export async function connectX(db: SQLiteDatabase, keys: OAuth1Keys): Promise<Connection> {
  const clean: OAuth1Keys = { consumerKey: keys.consumerKey.trim(), consumerSecret: keys.consumerSecret.trim(), token: keys.token.trim(), tokenSecret: keys.tokenSecret.trim() };
  const name = await xWhoAmI(clean);
  for (const f of X_FIELDS) await setSecret(`x_${f}`, clean[f]);
  const c = { name, connectedAt: new Date().toISOString() };
  await writeConn(db, X_KEY, c);
  if (!(await getHandle(db, 'x'))) await setHandle(db, 'x', name);
  return c;
}

export async function checkX(db: SQLiteDatabase): Promise<string> {
  const keys = await xKeys();
  if (!keys) throw new Error('Kayıtlı anahtar yok; yeniden bağlayın.');
  const name = await xWhoAmI(keys);
  const prev = await getXConnection(db);
  await writeConn(db, X_KEY, { name, connectedAt: prev?.connectedAt ?? new Date().toISOString() });
  return name;
}

export async function disconnectX(db: SQLiteDatabase): Promise<void> {
  for (const f of X_FIELDS) await setSecret(`x_${f}`, null);
  await writeConn(db, X_KEY, null);
}

/* ---------- LinkedIn ---------- */

const LI_KEY = 'social_linkedin';
const LI_ME = 'https://api.linkedin.com/v2/userinfo';

export const getLinkedInConnection = (db: SQLiteDatabase) => readConn(db, LI_KEY);

async function liWhoAmI(token: string): Promise<string> {
  const { status, body } = await getJson(LI_ME, { Authorization: `Bearer ${token}` });
  if (status === 200 && body) return String(body.name ?? [body.given_name, body.family_name].filter(Boolean).join(' ') ?? 'LinkedIn hesabı') || 'LinkedIn hesabı';
  if (status === 401) throw new Error('Anahtar geçersiz ya da süresi dolmuş. Token Generator\'dan yeni anahtar alın.');
  if (status === 403) throw new Error('Anahtarda gerekli izinler yok. Anahtarı oluştururken openid, profile ve w_member_social izinlerini seçin.');
  throw new Error(`LinkedIn yanıt vermedi (kod ${status}).`);
}

export async function connectLinkedIn(db: SQLiteDatabase, token: string): Promise<Connection> {
  const t = token.trim();
  const name = await liWhoAmI(t);
  await setSecret('linkedin_token', t);
  const c = { name, connectedAt: new Date().toISOString() };
  await writeConn(db, LI_KEY, c);
  return c;
}

export async function checkLinkedIn(db: SQLiteDatabase): Promise<string> {
  const t = await getSecret('linkedin_token');
  if (!t) throw new Error('Kayıtlı anahtar yok; yeniden bağlayın.');
  return liWhoAmI(t);
}

export async function disconnectLinkedIn(db: SQLiteDatabase): Promise<void> {
  await setSecret('linkedin_token', null);
  await writeConn(db, LI_KEY, null);
}
