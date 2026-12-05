import { useEffect, useState } from 'react';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useSQLiteContext } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { FALLBACK_URL, isStale, parseOpenEr, parseTcmb, TCMB_URL, type UsdTry } from '@/lib/fx';

const CACHE_KEY = 'fx_usd_try';

async function fetchText(url: string, timeoutMs = 10_000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function readCache(db: SQLiteDatabase): Promise<UsdTry | null> {
  try {
    const raw = await getSetting(db, CACHE_KEY);
    return raw ? (JSON.parse(raw) as UsdTry) : null;
  } catch {
    return null;
  }
}

/** Güncel dolar kuru: 6 saat önbellekte tutulur; TCMB, olmazsa yedek kaynak; ikisi de olmazsa son bilinen kur. */
export async function loadUsdTry(db: SQLiteDatabase, force = false): Promise<UsdTry | null> {
  const cached = await readCache(db);
  if (!force && !isStale(cached)) return cached;
  let fresh: UsdTry | null = null;
  try {
    fresh = parseTcmb(await fetchText(TCMB_URL));
  } catch {
    // Yedek kaynağa geçilir.
  }
  if (!fresh) {
    try {
      fresh = parseOpenEr(JSON.parse(await fetchText(FALLBACK_URL)));
    } catch {
      // Son bilinen kur kullanılır.
    }
  }
  if (fresh) {
    await setSetting(db, CACHE_KEY, JSON.stringify(fresh));
    return fresh;
  }
  return cached;
}

export function useUsdTry(): UsdTry | null {
  const db = useSQLiteContext();
  const [fx, setFx] = useState<UsdTry | null>(null);
  useEffect(() => {
    let alive = true;
    loadUsdTry(db)
      .then((v) => alive && setFx(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [db]);
  return fx;
}
