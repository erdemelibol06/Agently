import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { mirrorSecretText } from '@/features/social/metaService';
import { contentHash } from '@/lib/sync';
import { getTarget } from './syncService';

/**
 * Sunucudaki otomatik Instagram aktarımının ayarını güncel tutar: Facebook Sayfası bağlıysa Sayfa/Instagram
 * kimlikleri ve Sayfa anahtarı sunucuya (şifreli) gönderilir; bağlantı kaldırılınca sunucudan da silinir.
 * Yalnızca değişince gönderilir. Telefon web'e bağlı değilse bir şey yapmaz.
 */
export const AUTOMATION_SENT_KEY = 'automation_ig_sent';

export async function serverMirrorsInstagram(db: SQLiteDatabase): Promise<boolean> {
  return !!(await getSetting(db, AUTOMATION_SENT_KEY).catch(() => null));
}

export async function syncAutomation(db: SQLiteDatabase): Promise<void> {
  const t = await getTarget(db);
  if (!t) return;
  const sent = (await getSetting(db, AUTOMATION_SENT_KEY).catch(() => null)) ?? '';
  const r = await mirrorSecretText(db).catch(() => null);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (t.token) headers.Authorization = `Bearer ${t.token}`;
  if (!r || !r.ok) {
    if (!sent) return;
    const res = await fetch(`${t.base}/api/automation/instagram`, { method: 'PUT', headers, body: JSON.stringify({ enabled: false }) });
    if (res.ok) await setSetting(db, AUTOMATION_SENT_KEY, '');
    return;
  }
  const h = contentHash(r.text);
  if (h === sent) return;
  const res = await fetch(`${t.base}/api/automation/instagram`, { method: 'PUT', headers, body: JSON.stringify({ config: r.text }) });
  if (res.ok) await setSetting(db, AUTOMATION_SENT_KEY, h);
}

export interface AutomationStatus {
  enabled: boolean;
  last: { at: number; ok?: boolean; message: string; lastPublishedAt?: number | null } | null;
}

export async function automationStatus(db: SQLiteDatabase): Promise<AutomationStatus | null> {
  const t = await getTarget(db);
  if (!t) return null;
  const res = await fetch(`${t.base}/api/automation/instagram`, { headers: t.token ? { Authorization: `Bearer ${t.token}` } : {} }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json()) as AutomationStatus;
}
