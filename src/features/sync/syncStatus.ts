import { useEffect, useState } from 'react';

/** Eşitlemenin son durumu (ekranlarda göstermek için; bellekte). */
export interface SyncStatus {
  running: boolean;
  error: string | null;
  last: string | null;
  outcome: string | null;
}

let status: SyncStatus = { running: false, error: null, last: null, outcome: null };
const listeners = new Set<(s: SyncStatus) => void>();

export function setSyncStatus(patch: Partial<SyncStatus>) {
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<SyncStatus>;
  status = { ...status, ...clean };
  listeners.forEach((l) => l(status));
}

export function useSyncStatus(): SyncStatus {
  const [s, set] = useState(status);
  useEffect(() => {
    listeners.add(set);
    return () => {
      listeners.delete(set);
    };
  }, []);
  return s;
}
