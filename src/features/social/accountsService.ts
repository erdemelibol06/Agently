import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, getSocialAccounts, replaceSocialAccounts, setSetting, type SocialAccount } from '@/db/repositories';
import { normalizeHandle, platformLabel, type PlatformId } from '@/lib/social/platforms';
import { getSecret, setSecret } from '@/lib/secrets';

/**
 * Sosyal medya hesapları: her platformun hesap adresi (social_accounts tablosu) ve LinkedIn bağlantısı.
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
  /** Görünen ad (ör. kişi adı). */
  name: string;
  connectedAt: string;
  /** LinkedIn üye kimliği (gönderinin sahibi: urn:li:person:<sub>). */
  sub?: string;
  /** Paylaşım saatindeki bildirime dokununca LinkedIn'de yayınlansın mı (varsayılan açık). */
  auto?: boolean;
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

/* ---------- LinkedIn ---------- */

const LI_KEY = 'social_linkedin';
const LI_ME = 'https://api.linkedin.com/v2/userinfo';
const LI_TOKEN = 'linkedin_token';

export const getLinkedInConnection = (db: SQLiteDatabase) => readConn(db, LI_KEY);

async function liWhoAmI(token: string): Promise<{ name: string; sub: string }> {
  const { status, body } = await getJson(LI_ME, { Authorization: `Bearer ${token}` });
  if (status === 200 && body && typeof body.sub === 'string') {
    const name = String(body.name ?? [body.given_name, body.family_name].filter(Boolean).join(' ')) || 'LinkedIn hesabı';
    return { name, sub: body.sub };
  }
  if (status === 401) throw new Error('Anahtar geçersiz ya da süresi dolmuş. Token Generator\'dan yeni anahtar alın.');
  if (status === 403) throw new Error('Anahtarda gerekli izinler yok. Anahtarı oluştururken openid, profile ve w_member_social izinlerini seçin.');
  throw new Error(`LinkedIn yanıt vermedi (kod ${status}).`);
}

export async function connectLinkedIn(db: SQLiteDatabase, token: string): Promise<Connection> {
  const t = token.trim();
  const me = await liWhoAmI(t);
  await setSecret(LI_TOKEN, t);
  const c: Connection = { name: me.name, sub: me.sub, connectedAt: new Date().toISOString(), auto: true };
  await writeConn(db, LI_KEY, c);
  return c;
}

export async function checkLinkedIn(db: SQLiteDatabase): Promise<string> {
  const t = await getSecret(LI_TOKEN);
  if (!t) throw new Error('Kayıtlı anahtar yok; yeniden bağlayın.');
  const me = await liWhoAmI(t);
  const prev = await getLinkedInConnection(db);
  if (prev) await writeConn(db, LI_KEY, { ...prev, name: me.name, sub: me.sub });
  return me.name;
}

export async function setLinkedInAuto(db: SQLiteDatabase, auto: boolean): Promise<Connection | null> {
  const prev = await getLinkedInConnection(db);
  if (!prev) return null;
  const next = { ...prev, auto };
  await writeConn(db, LI_KEY, next);
  return next;
}

export const linkedInToken = () => getSecret(LI_TOKEN);

export async function disconnectLinkedIn(db: SQLiteDatabase): Promise<void> {
  await setSecret(LI_TOKEN, null);
  await writeConn(db, LI_KEY, null);
}
