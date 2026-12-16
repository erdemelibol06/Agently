/**
 * Web sürümü: ana ekran uygulaması (PWA) ve web bildirimleri. Yalnızca tarayıcıda çağrılır.
 * Bildirimler sunucudan şifreli gelir (Web Push); iPhone'da yalnızca ana ekrana eklenmiş uygulamada çalışır (iOS 16.4+).
 */
import { serverFetch } from './server';

const hasWindow = () => typeof window !== 'undefined' && typeof navigator !== 'undefined';

export function isIOS(): boolean {
  if (!hasWindow()) return false;
  const ua = navigator.userAgent;
  // iPadOS kendini Mac olarak tanıtır; dokunmatik ekran ayırt eder.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Ana ekrandan (tam ekran uygulama olarak) mı açıldı? */
export function isStandalone(): boolean {
  if (!hasWindow()) return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function pushSupported(): boolean {
  return hasWindow() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** Bildirim neden kullanılamıyor? null: kullanılabilir. */
export function pushBlocker(): 'ios-install' | 'unsupported' | 'denied' | null {
  if (isIOS() && !isStandalone()) return 'ios-install';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return null;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!hasWindow() || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

const b64uToBytes = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
};

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = (await navigator.serviceWorker.getRegistration('/')) ?? (await registerServiceWorker());
  return reg ? reg.pushManager.getSubscription() : null;
}

export interface PushPrefs {
  post: boolean;
  problems: boolean;
  plan: boolean;
}
export interface PushState {
  registered: boolean;
  devices: number;
  prefs: PushPrefs;
}

export async function pushState(): Promise<PushState> {
  const sub = await currentSubscription().catch(() => null);
  const res = await serverFetch('/api/push/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub?.endpoint ?? null }) });
  if (!res.ok) throw new Error('Bildirim durumu okunamadı.');
  const j = (await res.json()) as PushState;
  return { ...j, registered: j.registered && !!sub && Notification.permission === 'granted' };
}

/** Kullanıcı düğmeye bastığında çağrılmalı (tarayıcı izni yalnızca dokunuşla sorar). */
export async function enablePush(device: string): Promise<void> {
  const block = pushBlocker();
  if (block === 'ios-install') throw new Error("iPhone'da bildirimler için önce Agently'yi ana ekrana ekleyin ve oradan açın.");
  if (block === 'unsupported') throw new Error('Bu tarayıcı bildirimleri desteklemiyor.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Bildirim izni verilmedi. Tarayıcı/iPhone ayarlarından Agently için bildirimlere izin verin.');
  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  await navigator.serviceWorker.ready;
  const keyRes = await serverFetch('/api/push/key');
  if (!keyRes.ok) throw new Error('Sunucuya ulaşılamadı.');
  const { publicKey } = (await keyRes.json()) as { publicKey: string };
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(publicKey) as BufferSource });
  const j = sub.toJSON();
  const res = await serverFetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, device }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Kayıt yapılamadı.');
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await serverFetch('/api/push/unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
  await sub.unsubscribe().catch(() => {});
}

export async function savePushPrefs(p: Partial<PushPrefs>): Promise<PushPrefs> {
  const res = await serverFetch('/api/push/prefs', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
  if (!res.ok) throw new Error('Kaydedilemedi.');
  return ((await res.json()) as { prefs: PushPrefs }).prefs;
}

export async function sendTestPush(): Promise<number> {
  const res = await serverFetch('/api/push/test', { method: 'POST' });
  const j = (await res.json().catch(() => ({}))) as { sent?: number };
  return j.sent ?? 0;
}

/** Bu cihazın kısa adı (bildirim listesinde görünür). */
export function deviceName(): string {
  if (!hasWindow()) return 'Web';
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows bilgisayar';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'Tarayıcı';
}
