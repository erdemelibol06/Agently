import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getPosts } from '@/db/contentRepository';
import { lastBackupAt } from '@/features/backup/backupService';
import { loadAiState } from '@/features/ai/aiService';
import { getLinkedInConnection } from '@/features/social/accountsService';
import { checkConnection, getMetaConfig } from '@/features/social/metaService';
import { getTarget, type SyncTarget } from '@/features/sync/syncService';
import { daysSince } from '@/lib/backup';
import { buildChecks, type HealthCheck, type ServerHealth } from '@/lib/health';
import { daysLeft, LINKEDIN_TOKEN_DAYS } from '@/lib/social/platforms';
import { isIOS, isStandalone, pushBlocker, pushState } from '@/lib/web/pwa';
import { account } from '@/lib/web/passkey';

const WEB = Platform.OS === 'web';
const DAY = 86_400_000;

async function api(t: SyncTarget, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (t.token) headers.set('Authorization', `Bearer ${t.token}`);
  const res = await fetch(t.base + path, { ...init, headers });
  if (!res.ok) throw new Error(res.status === 401 ? 'Oturum kapanmış' : `Sunucu yanıt vermedi (${res.status})`);
  return res.json();
}

export async function fetchServerHealth(t: SyncTarget, fresh = false): Promise<ServerHealth> {
  return (await api(t, `/api/health${fresh ? '?fresh=1' : ''}`)) as ServerHealth;
}

/** Sunucudaki Instagram aktarımını hemen çalıştırır. */
export async function runInstagramNow(db: SQLiteDatabase): Promise<{ ok: boolean; message: string }> {
  const t = await getTarget(db);
  if (!t) throw new Error("Telefon web'e bağlı değil.");
  return (await api(t, '/api/automation/instagram/run', { method: 'POST' })) as { ok: boolean; message: string };
}

export async function clearServerErrors(db: SQLiteDatabase): Promise<void> {
  const t = await getTarget(db);
  if (t) await api(t, '/api/health/errors', { method: 'DELETE' });
}

const trDate = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);

/** Bütün denetimleri çalıştırır. `syncError`: arka plandaki eşitlemenin son hatası. */
export async function runHealthChecks(db: SQLiteDatabase, opts: { syncError?: string | null; fresh?: boolean } = {}): Promise<{ checks: HealthCheck[]; server: ServerHealth | null }> {
  const now = Date.now();
  const target = await getTarget(db).catch(() => null);
  let server: ServerHealth | null = null;
  let serverError: string | null = null;
  if (target) {
    try {
      server = await fetchServerHealth(target, opts.fresh);
    } catch (e) {
      serverError = (e as Error).message;
    }
  }
  const meta = await getMetaConfig(db).catch(() => null);
  // Sunucu Facebook anahtarını denetleyemiyorsa (bağlı değil ya da aktarım kurulmamış) cihazdan denenir.
  let localFb: { ok: boolean; message: string } | null = null;
  if (meta && !server?.facebook) {
    const r = await checkConnection(db).catch((e) => ({ ok: false as const, message: (e as Error).message }));
    localFb = r.ok ? { ok: true, message: '' } : { ok: false, message: r.message };
  }
  const li = await getLinkedInConnection(db).catch(() => null);
  const ai = await loadAiState(db).catch(() => null);
  const aiKeyProviders = ai ? Object.values(ai.providers).filter((p) => p.configured && p.provider.keyFields.some((f) => !f.optional)).length : 0;
  const posts = await getPosts(db).catch(() => []);
  const busy = new Set(posts.map((p) => p.scheduledAt.slice(0, 10)));
  const days = Array.from({ length: 7 }, (_, k) => trDate(now + k * DAY));
  const emptyDays = days.filter((d) => !busy.has(d));
  const emptySoon = emptyDays.filter((d) => d <= days[2]);
  let push = null;
  let security = null;
  if (WEB) {
    const st = await pushState().catch(() => null);
    push = { standalone: isStandalone(), ios: isIOS(), registered: st ? st.registered : null, blocker: pushBlocker() };
    const acc = await account.get().catch(() => null);
    if (acc) security = { passkeys: acc.credentials.length, recoveryLeft: acc.recoveryCodesLeft };
  }
  const checks = buildChecks({
    now,
    web: WEB,
    paired: !!target,
    server,
    serverError,
    syncError: opts.syncError ?? null,
    meta: meta ? { pageName: meta.pageName, igId: meta.igId, igUsername: meta.igUsername, autoFacebook: meta.autoFacebook } : null,
    localFb,
    linkedin: li ? { name: li.name, daysLeft: daysLeft(li.connectedAt, LINKEDIN_TOKEN_DAYS, new Date(now)) } : null,
    aiKeyProviders,
    emptyDays,
    emptySoon,
    localBackupDays: daysSince(await lastBackupAt(db).catch(() => null), new Date(now)),
    push,
    security,
  });
  return { checks, server };
}
