import { useEffect, useRef } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import { reloadAppAsync } from 'expo';
import { useSQLiteContext } from 'expo-sqlite';
import { useSetup } from '@/features/setup/SetupContext';
import { applyStoryResults, syncAutomation } from './automationService';
import { syncLinkedInQueue } from './linkedinQueue';
import { importServerProduction, sendProductionPlan } from '@/features/pool/serverProduction';
import { reportError, setErrorTarget } from '@/lib/errorLog';
import { getTarget, resolveConflict, runSync, type SyncOutcome } from './syncService';
import { setSyncStatus } from './syncStatus';

const PUSH_EVERY_MS = 45_000;

async function reload() {
  if (Platform.OS === 'web') {
    location.reload();
    return;
  }
  await reloadAppAsync('Eşitleme').catch(() => {});
}

/**
 * Arka planda eşitleme: açılışta ve uygulamaya dönüldüğünde sunucudaki yeni veriyi alır (uygulama yenilenir);
 * değişiklikleri 45 saniyede bir ve uygulamadan çıkarken gönderir. Telefon web'e bağlı değilse bir şey yapmaz.
 */
export function SyncBridge() {
  const db = useSQLiteContext();
  const { ready, setupDone } = useSetup();
  const busy = useRef(false);
  const asked = useRef(false);

  useEffect(() => {
    if (!ready) return;
    let alive = true;

    const askConflict = (o: Extract<SyncOutcome, { kind: 'conflict' }>) => {
      if (asked.current) return;
      asked.current = true;
      const other = o.device ? `"${o.device}" cihazında` : 'Diğer cihazda';
      Alert.alert(
        'İki cihazda da değişiklik var',
        `${other} yapılan değişiklikler sunucuya kaydedilmiş, bu cihazda da gönderilmemiş değişiklikler var. Hangisi kalsın? Diğerindeki son değişiklikler silinir.`,
        [
          { text: 'Sonra karar ver', style: 'cancel', onPress: () => (asked.current = false) },
          { text: 'Sunucudakini al', onPress: () => act(() => resolveConflict(db, 'server')) },
          { text: 'Bu cihazdakini gönder', onPress: () => act(() => resolveConflict(db, 'local')) },
        ],
      );
    };

    const act = async (fn: () => Promise<SyncOutcome>) => {
      if (busy.current) return;
      busy.current = true;
      setSyncStatus({ running: true });
      try {
        const o = await fn();
        setSyncStatus({ running: false, error: null, last: o.kind === 'none' || o.kind === 'off' ? undefined : new Date().toISOString(), outcome: o.kind });
        if (o.kind === 'pulled') await reload();
        else if (o.kind === 'conflict' && alive) askConflict(o);
        else if (o.kind === 'pushed') asked.current = false;
      } catch (e) {
        setSyncStatus({ running: false, error: e instanceof Error ? e.message : String(e) });
        reportError('Eşitleme', e);
      } finally {
        busy.current = false;
      }
    };

    getTarget(db)
      .then((t) => setErrorTarget(t, Platform.OS === 'web' ? 'Web' : 'Telefon'))
      .catch(() => {});

    const full = async () => {
      await act(() => runSync(db, { allowPull: true, fresh: !setupDone }));
      if (setupDone) {
        syncAutomation(db).catch(() => {});
        applyStoryResults(db).catch(() => {});
        syncLinkedInQueue(db).catch(() => {});
        // Sunucunun ürettiği görseller Havuz'a alınır, sonra güncel eksikler bildirilir.
        importServerProduction(db)
          .catch(() => 0)
          .then(() => sendProductionPlan(db))
          .catch(() => {});
      }
    };
    const pushOnly = async () => {
      await act(() => runSync(db, { allowPull: false, fresh: !setupDone }));
      if (setupDone) {
        syncLinkedInQueue(db).catch(() => {});
        applyStoryResults(db).catch(() => {});
        sendProductionPlan(db).catch(() => {});
      }
    };

    full();
    const timer = setInterval(pushOnly, PUSH_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') full();
      else if (s === 'background') pushOnly();
    });
    const onVis = () => (document.visibilityState === 'visible' ? full() : pushOnly());
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      clearInterval(timer);
      sub.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onVis);
    };
  }, [db, ready, setupDone]);

  // Yakalanmayan hatalar Durum ekranındaki "Son hatalar"a düşer (sunucuya bağlıysa).
  useEffect(() => {
    if (Platform.OS === 'web') {
      // Uygulama güncellendiyse eski sürümün istediği sayfa parçası sunucuda artık yoktur: sayfa bir kez yenilenir.
      const staleChunk = (x: unknown) => {
        const m = String((x as { message?: string })?.message ?? x ?? '');
        if (!/AsyncRequireError|Loading module .* failed|ChunkLoadError/i.test(m)) return false;
        const last = Number(sessionStorage.getItem('agently_chunk_reload') || 0);
        if (Date.now() - last < 60_000) return false;
        sessionStorage.setItem('agently_chunk_reload', String(Date.now()));
        location.reload();
        return true;
      };
      const onErr = (e: ErrorEvent) => {
        if (!staleChunk(e.error ?? e.message)) reportError('Ekran', e.error ?? e.message);
      };
      const onRej = (e: PromiseRejectionEvent) => {
        if (!staleChunk(e.reason)) reportError('İşlem', e.reason);
      };
      window.addEventListener('error', onErr);
      window.addEventListener('unhandledrejection', onRej);
      return () => {
        window.removeEventListener('error', onErr);
        window.removeEventListener('unhandledrejection', onRej);
      };
    }
    const eu = (globalThis as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } }).ErrorUtils;
    if (!eu) return;
    const prev = eu.getGlobalHandler();
    eu.setGlobalHandler((e, fatal) => {
      reportError(fatal ? 'Çökme' : 'Ekran', e);
      prev(e, fatal);
    });
    return () => eu.setGlobalHandler(prev);
  }, []);

  return null;
}
