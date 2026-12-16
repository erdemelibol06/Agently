import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { registerServiceWorker } from '@/lib/web/pwa';

/** Web: servis çalışanını kaydeder; bildirime dokunulunca açık uygulamada ilgili sayfaya gider. */
export function PwaBridge() {
  const router = useRouter();
  useEffect(() => {
    registerServiceWorker();
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type === 'agently-open' && typeof d.url === 'string' && d.url.startsWith('/') && !d.url.startsWith('//')) router.push(d.url as never);
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [router]);
  return null;
}
