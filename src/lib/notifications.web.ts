/**
 * Web sürümü: telefonun yerel bildirimleri yok. Hatırlatmalar telefonda (eşleştirilmiş uygulama) ve
 * ileride sunucudan web bildirimi olarak gelecek. Buradaki işlevler sessizce hiçbir şey yapmaz.
 */
import type { OneTap } from './social/reminder';

export const CHANNEL_ID = 'default';
const denied = { granted: false, status: 'denied', canAskAgain: false } as const;

export const Notifications = {
  getPermissionsAsync: async () => denied,
  requestPermissionsAsync: async () => denied,
  useLastNotificationResponse: (): null => null,
  getExpoPushTokenAsync: async (_: unknown): Promise<{ data: string }> => {
    throw new Error('Web sürümünde anlık bildirim yok');
  },
  cancelScheduledNotificationAsync: async (_: string) => {},
};

export async function ensureNotificationPermission(): Promise<boolean> {
  return false;
}
export async function setMonthlySourceReminder(_enabled: boolean): Promise<boolean> {
  return false;
}
export async function schedulePostReminder(_post: { id: number; name: string; at: Date; oneTap: OneTap[]; facebookAuto?: boolean }): Promise<string | null> {
  return null;
}
export async function cancelPostReminder(_id: number): Promise<void> {}
export async function scheduleAgendaReminder(_post: { id: number; name: string; at: Date }): Promise<void> {}
export async function scheduleWeeklySummary(_s: { at: Date; title: string; body: string; url: string } | null): Promise<void> {}
export async function notifyGlossaryReview(_count: number): Promise<void> {}
