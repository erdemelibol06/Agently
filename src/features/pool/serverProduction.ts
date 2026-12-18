import type { SQLiteDatabase } from 'expo-sqlite';
import { recordSpend } from '@/db/aiRepository';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { addPoolItem, getAllPoolItems, getPoolDays, getRejectedUrls, markChecked, rejectUrl, setPoolDayStatus } from '@/db/poolRepository';
import { findProvider, serverCandidates } from '@/features/ai/aiService';
import { dayContextOf } from '@/features/ai/samples';
import { serverCheckers } from '@/features/ai/vision';
import { loadPoolOccurrences } from '@/features/calendar/occurrences';
import { saveToGallery } from '@/features/gallery/galleryService';
import { getTarget } from '@/features/sync/syncService';
import { stockAvoidTerms } from '@/lib/ai/prompts';
import { callCost, monthOf } from '@/lib/ai/spend';
import { todayIso } from '@/lib/calendar/engine';
import { ALTERNATIVES, keyOf, planJobs, PRODUCTION_DAYS } from '@/lib/pool/plan';
import type { ProdJob, ProdPlan } from '@/lib/pool/serverPlan';
import { contentHash } from '@/lib/sync';

/**
 * Sunucuda görsel üretimi: görseli eksik günler ve model sırası sunucuya bildirilir (yalnızca değişince); sunucu
 * görselleri üretip denetler; uygulama açılınca sonuçlar Havuz'a ve Galeri'ye alınır. Uygulamanın kendi üretimi
 * çalışırken sunucuya iş verilmez (aynı gün iki yerde üretilmesin).
 */
const SENT_KEY = 'automation_prod_sent';
let localRunning = false;
const importListeners = new Set<() => void>();

/** Sunucudan görsel alınınca (Havuz ekranları tazelensin). */
export function onServerImport(fn: () => void): () => void {
  importListeners.add(fn);
  return () => {
    importListeners.delete(fn);
  };
}

/** Havuz motoru çalışmaya başlayınca / bitince. */
export function setLocalProduction(running: boolean) {
  localRunning = running;
}

async function call(db: SQLiteDatabase, path: string, init: RequestInit = {}): Promise<Response | null> {
  const t = await getTarget(db);
  if (!t) return null;
  const headers = new Headers(init.headers);
  if (t.token) headers.set('Authorization', `Bearer ${t.token}`);
  return fetch(`${t.base}${path}`, { ...init, headers }).catch(() => null);
}

interface ServerItem {
  id: number;
  job_key: string;
  day_id: string;
  occ_start: string;
  status: 'accepted' | 'rejected' | 'done';
  file_name: string | null;
  style: number | null;
  source: string | null;
  provider_id: string | null;
  provider_name: string | null;
  model_id: string | null;
  author: string | null;
  source_url: string | null;
  prompt: string | null;
  note: string | null;
}

/** Sunucunun ürettiklerini Havuz'a alır. Dönen: Havuz'a eklenen görsel sayısı. */
export async function importServerProduction(db: SQLiteDatabase): Promise<number> {
  const res = await call(db, '/api/automation/production');
  if (!res?.ok) return 0;
  const { items } = ((await res.json().catch(() => null)) ?? {}) as { items?: ServerItem[] };
  if (!items?.length) return 0;
  const occ = await loadPoolOccurrences(db, todayIso(), PRODUCTION_DAYS).catch(() => []);
  const ends = new Map(occ.map((o) => [keyOf(o.dayId, o.start), o]));
  const ack: number[] = [];
  let added = 0;
  for (const it of items) {
    try {
      const o = ends.get(keyOf(it.day_id, it.occ_start));
      if (it.status === 'done') {
        const days = await getPoolDays(db);
        const d = days.find((x) => x.dayId === it.day_id && x.occStart === it.occ_start);
        if (o && d?.status !== 'done') await setPoolDayStatus(db, { dayId: it.day_id, occStart: it.occ_start, occEnd: o.end, status: 'done', imageNote: it.note });
        ack.push(it.id);
        continue;
      }
      if (!it.file_name) {
        ack.push(it.id);
        continue;
      }
      const p = it.provider_id ? findProvider(it.provider_id) : undefined;
      if (it.provider_id && it.model_id) {
        await recordSpend(db, { providerId: it.provider_id, modelId: it.model_id, month: monthOf(new Date()), kind: 'image', ok: true, cost: callCost(p, 'image') }).catch(() => {});
      }
      const existing = (await getAllPoolItems(db)).filter((i) => i.dayId === it.day_id && i.occStart === it.occ_start);
      const fits = it.status === 'accepted' && !!o && existing.length < ALTERNATIVES && !existing.some((i) => i.selected);
      if (fits) {
        const newId = await addPoolItem(db, {
          dayId: it.day_id,
          occStart: it.occ_start,
          fileName: it.file_name,
          source: it.source === 'stock' ? 'stock' : 'ai',
          providerId: it.provider_id,
          providerName: it.provider_name,
          style: it.style,
          author: it.author,
          sourceUrl: it.source_url,
        });
        await markChecked(db, newId);
        await saveToGallery(db, { fileName: it.file_name, origin: 'generated', topic: o?.name, providerName: it.provider_name, author: it.author, sourceUrl: it.source_url, ref: `pool:${newId}`, prompt: it.prompt });
        added++;
      } else {
        // Konuya uymayan (ya da gün dolmuşsa fazla) görsel kaybolmaz: Galeri'ye notla kaydedilir.
        await saveToGallery(db, { fileName: it.file_name, origin: 'generated', topic: o?.name, providerName: it.provider_name, author: it.author, sourceUrl: it.source_url, note: it.note ?? (it.status === 'accepted' ? 'Havuz doluydu' : 'Konuya uymadı'), prompt: it.prompt });
        if (it.status === 'rejected' && it.source_url) await rejectUrl(db, it.source_url).catch(() => {});
      }
      ack.push(it.id);
    } catch {
      // Bu öğe bir sonraki açılışta yeniden denenir.
    }
  }
  if (added > 0) importListeners.forEach((l) => l());
  if (ack.length) await call(db, '/api/automation/production/ack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ack }) });
  return added;
}

/** Görseli eksik günleri ve model sırasını sunucuya bildirir. */
export async function sendProductionPlan(db: SQLiteDatabase): Promise<void> {
  if (!(await getTarget(db))) return;
  const sent = (await getSetting(db, SENT_KEY).catch(() => null)) ?? '';
  const [occ, days, items, profile] = await Promise.all([loadPoolOccurrences(db, todayIso(), PRODUCTION_DAYS), getPoolDays(db), getAllPoolItems(db), getProfile(db).catch(() => null)]);
  const agencyName = profile?.title || undefined;
  const jobs: ProdJob[] = localRunning
    ? []
    : planJobs(occ, days, items).map((j) => {
        const day = dayContextOf(j.occurrence, agencyName);
        return { key: keyOf(j.occurrence.dayId, j.occurrence.start), dayId: j.occurrence.dayId, occStart: j.occurrence.start, day, styles: j.styles, avoid: stockAvoidTerms(day), avoidProvider: j.avoidProvider };
      });
  const plan: ProdPlan = {
    image: await serverCandidates(db, 'image'),
    text: await serverCandidates(db, 'text'),
    checkers: await serverCheckers(db).catch(() => []),
    jobs,
    excludeUrls: [...items.map((i) => i.sourceUrl).filter((u): u is string => !!u), ...(await getRejectedUrls(db))],
  };
  const body = JSON.stringify(plan);
  const h = contentHash(body);
  if (h === sent) return;
  const res = await call(db, '/api/automation/production', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
  if (res?.ok) await setSetting(db, SENT_KEY, h);
}
