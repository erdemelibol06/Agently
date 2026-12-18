import { onServerImport } from './serverProduction';
import React, { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { PoolEngine, type EngineState } from './engine';

const Ctx = createContext<PoolEngine | null>(null);

export function PoolProvider({ children }: { children: React.ReactNode }) {
  const db = useSQLiteContext();
  const engine = useMemo(() => new PoolEngine(db), [db]);

  useEffect(() => {
    engine.init().catch(() => {});
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') engine.resumeIfDue();
    });
    const off = onServerImport(() => engine.touch());
    return () => {
      sub.remove();
      off();
    };
  }, [engine]);

  return <Ctx.Provider value={engine}>{children}</Ctx.Provider>;
}

export function usePoolEngine(): PoolEngine {
  const e = useContext(Ctx);
  if (!e) throw new Error('PoolProvider eksik');
  return e;
}

export function usePoolState(): EngineState {
  const e = usePoolEngine();
  return useSyncExternalStore(e.subscribe, e.getState);
}
