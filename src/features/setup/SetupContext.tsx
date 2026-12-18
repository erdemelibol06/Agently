import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { getSetting, SETTINGS, setSetting } from '@/db/repositories';

interface SetupState {
  ready: boolean;
  setupDone: boolean;
  initialStep: number;
  saveStep: (step: number) => Promise<void>;
  completeSetup: () => Promise<void>;
  /** Sihirbazı baştan açar; girilen bilgiler silinmez. */
  resetSetup: () => Promise<void>;
}

const SetupContext = createContext<SetupState | null>(null);

export function SetupProvider({ children }: { children: React.ReactNode }) {
  const db = useSQLiteContext();
  const [ready, setReady] = useState(false);
  const [setupDone, setSetupDone] = useState(false);
  const [initialStep, setInitialStep] = useState(0);

  useEffect(() => {
    (async () => {
      const done = await getSetting(db, SETTINGS.setupCompleted);
      const step = await getSetting(db, SETTINGS.setupStep);
      setSetupDone(done === 'true');
      setInitialStep(Math.max(0, Number(step ?? 0) || 0));
    })()
      .catch(() => {})
      // Okuma başarısız olsa da uygulama yükleniyor ekranında takılı kalmasın.
      .finally(() => setReady(true));
  }, [db]);

  const saveStep = useCallback((step: number) => setSetting(db, SETTINGS.setupStep, String(step)), [db]);

  const completeSetup = useCallback(async () => {
    await setSetting(db, SETTINGS.setupCompleted, 'true');
    setSetupDone(true);
  }, [db]);

  const resetSetup = useCallback(async () => {
    await setSetting(db, SETTINGS.setupCompleted, 'false');
    await setSetting(db, SETTINGS.setupStep, '0');
    setInitialStep(0);
    setSetupDone(false);
  }, [db]);

  return (
    <SetupContext.Provider value={{ ready, setupDone, initialStep, saveStep, completeSetup, resetSetup }}>{children}</SetupContext.Provider>
  );
}

export function useSetup(): SetupState {
  const ctx = useContext(SetupContext);
  if (!ctx) throw new Error('useSetup SetupProvider içinde kullanılmalı');
  return ctx;
}
