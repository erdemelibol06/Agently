import type { SQLiteDatabase } from 'expo-sqlite';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import type { CaptionContact } from '@/lib/caption';

const KEY = 'caption_contact';

/** Paylaşım metinlerine WhatsApp ve site satırı eklensin mi (varsayılan: evet)? */
export async function getCaptionContactEnabled(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, KEY)) !== '0';
}

export async function setCaptionContactEnabled(db: SQLiteDatabase, on: boolean): Promise<void> {
  await setSetting(db, KEY, on ? '1' : '0');
}

/** Metinlerin altına eklenecek iletişim bilgisi (kapalıysa null). */
export async function getCaptionContact(db: SQLiteDatabase): Promise<CaptionContact | null> {
  if (!(await getCaptionContactEnabled(db))) return null;
  const p = await getProfile(db);
  return p.phone.trim() || p.website.trim() ? { phone: p.phone, website: p.website } : null;
}
