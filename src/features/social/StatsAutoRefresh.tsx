import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { autoRefreshDue, STATS_AUTO_KEY } from '@/lib/social/stats';
import { getMetaConfig } from './metaService';
import { refreshStats } from './statsService';

let running = false;

/**
 * Performans sayılarını haftada bir kendiliğinden yeniler. Expo Go arka planda kod çalıştıramadığı için
 * yenileme uygulama açıldığında ya da öne geldiğinde, son yenilemeden 7 gün geçtiyse sessizce yapılır.
 */
export function StatsAutoRefresh() {
  const db = useSQLiteContext();
  useEffect(() => {
    const check = async () => {
      if (running) return;
      running = true;
      try {
        if (!(await getMetaConfig(db))) return;
        if (!autoRefreshDue(await getSetting(db, STATS_AUTO_KEY), new Date())) return;
        const r = await refreshStats(db, { force: false });
        if (r.connected) await setSetting(db, STATS_AUTO_KEY, new Date().toISOString());
      } catch {
        // Ağ yoksa bir sonraki açılışta yeniden denenir.
      } finally {
        running = false;
      }
    };
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [db]);
  return null;
}
