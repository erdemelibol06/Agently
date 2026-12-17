/**
 * Sunucuda görsel üretimi (5 dakikada bir, telefon ve bilgisayar kapalıyken de). Uygulamanın bildirdiği plandaki
 * en yakın günden başlayarak her çalışmada bir gün ele alınır: sahne tarifi → görsel (kullanıcının model sırası, ücretsizler
 * önce) → konuya uygunluk denetimi. Denetlenemeyen görsel Havuz'a girmez. Sonuç uygulama açılınca Havuz'a alınır.
 */
import * as adapters from '../../src/lib/ai/adapters';
import { briefFromVisual, buildImageBriefRequest, parseImageBrief, type ImageBrief } from '../../src/lib/ai/prompts';
import { buildRelevanceRequest, isAccepted, parseVerdict } from '../../src/lib/ai/relevance';
import { AiError } from '../../src/lib/ai/types';
import { hasRequired, MAX_CHECKS_PER_DAY, orderFor, parseProdPlan, prodJobRef, STOCK_PROVIDERS, TRIES_PER_ALTERNATIVE, type ProdCandidate, type ProdChecker, type ProdJob, type ProdPlan } from '../../src/lib/pool/serverPlan';
import { ALTERNATIVES } from '../../src/lib/pool/plan';
import { getMeta, setMeta } from './automation';
import { saveMedia } from './media';
import { decryptSecret, json, now, type Env } from './util';

const PLAN = 'production_plan';
const LOCK_MS = 14 * 60_000;
const KEEP_MS = 30 * 24 * 3600_000;

async function keysOf(env: Env, names: Record<string, string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [field, name] of Object.entries(names)) {
    const r = await env.DB.prepare('SELECT box FROM secrets WHERE name = ?').bind(name).first<{ box: string }>();
    if (!r) continue;
    try {
      out[field] = await decryptSecret(env, r.box, 'secret:' + name);
    } catch {
      // Okunamayan anahtar yok sayılır.
    }
  }
  return out;
}

export async function handleProduction(env: Env, req: Request, path: string): Promise<Response | null> {
  if (path === '/api/automation/production' && req.method === 'PUT') {
    const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (body?.enabled === false) {
      await env.DB.prepare('DELETE FROM meta WHERE key = ?').bind(PLAN).run();
      return json({ ok: true, enabled: false });
    }
    const plan = parseProdPlan(body);
    if (!plan) return json({ error: 'Geçersiz plan' }, 400);
    const raw = JSON.stringify(plan);
    if (raw.length > 900_000) return json({ error: 'Plan çok büyük' }, 400);
    await setMeta(env, PLAN, { at: now(), plan });
    return json({ ok: true, jobs: plan.jobs.length });
  }
  if (path === '/api/automation/production' && req.method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM server_pool ORDER BY id').all<Record<string, unknown>>();
    return json({ items: rows.results, last: await getMeta(env, 'production_last') });
  }
  if (path === '/api/automation/production/ack' && req.method === 'POST') {
    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is number => Number.isInteger(x)).slice(0, 500) : [];
    for (const id of ids) await env.DB.prepare('DELETE FROM server_pool WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  return null;
}

class Pause extends Error {}

/** Kullanıcının sırasıyla görsel: kota/ağ/anahtar hatasında sıradakine geçilir. Hepsi kotadaysa Pause. */
async function makeImage(env: Env, list: ProdCandidate[], req: adapters.ImageRequest): Promise<{ c: ProdCandidate; fileName: string; attribution?: adapters.Attribution } | null> {
  let quota = 0;
  let tried = 0;
  for (const c of list) {
    const keys = await keysOf(env, c.keyNames);
    if (!hasRequired(c, keys)) continue;
    tried++;
    try {
      const res = await adapters.generateImage(c.providerId, c.modelId, keys, req);
      let bytes: Uint8Array;
      let type: string;
      if (res.image.type === 'base64') {
        bytes = Uint8Array.from(atob(res.image.data), (ch) => ch.charCodeAt(0));
        type = res.image.mimeType;
      } else {
        const r = await fetch(res.image.url, { headers: res.image.headers });
        if (!r.ok) throw new AiError('network', `Görsel indirilemedi (${r.status})`);
        bytes = new Uint8Array(await r.arrayBuffer());
        type = r.headers.get('Content-Type') ?? 'image/jpeg';
      }
      const ext = /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg';
      const fileName = await saveMedia(env, `ai-${c.providerId.replace(/[^a-z0-9-]/gi, '')}`, ext, bytes);
      return { c, fileName, attribution: res.attribution };
    } catch (e) {
      if (e instanceof AiError && e.type === 'quota') quota++;
    }
  }
  if (tried > 0 && quota === tried) throw new Pause('Görsel modellerinin kotası doldu.');
  return null;
}

async function makeBrief(env: Env, plan: ProdPlan, job: ProdJob, variant: number): Promise<ImageBrief | null> {
  const direct = briefFromVisual(job.day, variant);
  if (direct) return direct;
  const req = buildImageBriefRequest(job.day);
  for (const c of plan.text) {
    const keys = await keysOf(env, c.keyNames);
    if (!hasRequired(c, keys)) continue;
    try {
      const r = await adapters.generateText(c.providerId, c.modelId, keys, req);
      const b = parseImageBrief(r.text, job.day, variant);
      if (b) return b;
    } catch {
      // Sıradaki metin modeli.
    }
  }
  return null;
}

type Check = { status: 'accepted' | 'rejected'; reason: string } | { status: 'unavailable' };

async function check(env: Env, checkers: ProdChecker[], fileName: string, bytes: Uint8Array, mimeType: string, job: ProdJob, scene: string | undefined): Promise<Check> {
  let b64 = '';
  for (let i = 0; i < bytes.length; i += 0x8000) b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  b64 = btoa(b64);
  const req = buildRelevanceRequest({ name: job.day.name, description: job.day.description, category: job.day.category, solemn: job.day.solemn, scene });
  for (const c of checkers) {
    const keys = await keysOf(env, c.keyNames);
    if (Object.keys(keys).length === 0) continue;
    for (const model of c.models) {
      try {
        const verdict = parseVerdict(await adapters.analyzeImage(c.providerId, model, keys, { ...req, imageBase64: b64, mimeType }));
        if (verdict) return { status: isAccepted(verdict) ? 'accepted' : 'rejected', reason: verdict.reason || 'Konuya uymadı' };
      } catch (e) {
        if (e instanceof AiError && e.type === 'auth') break;
      }
    }
  }
  void fileName;
  return { status: 'unavailable' };
}

async function readBytes(env: Env, name: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  const { readMediaBytes } = await import('./media');
  const meta = await env.DB.prepare('SELECT content_type FROM media_files WHERE name = ?').bind(name).first<{ content_type: string }>();
  const bytes = await readMediaBytes(env, name);
  return bytes && meta ? { bytes, type: meta.content_type } : null;
}

async function deleteMedia(env: Env, name: string) {
  await env.DB.batch([env.DB.prepare('DELETE FROM media_chunks WHERE name = ?').bind(name), env.DB.prepare('DELETE FROM media_files WHERE name = ?').bind(name)]);
}

/** Cron: plandaki sıradaki gün. */
export async function productionCron(env: Env): Promise<void> {
  const stored = await getMeta<{ at: number; plan: ProdPlan }>(env, PLAN);
  const plan = stored ? parseProdPlan(stored.plan) : null;
  if (!plan || plan.jobs.length === 0) return;
  const state = await getMeta<{ lockUntil?: number; pauseUntil?: number }>(env, 'production_state');
  if ((state?.lockUntil ?? 0) > now() || (state?.pauseUntil ?? 0) > now()) return;
  if (plan.checkers.length === 0) {
    await setMeta(env, 'production_last', { at: now(), ok: false, message: 'Görsel denetimi için Gemini anahtarı gerekli; sunucu görsel üretmiyor.' });
    return;
  }
  await env.DB.prepare("DELETE FROM automation_done WHERE kind = 'prod' AND at < ?").bind(now() - KEEP_MS).run();
  const doneRows = await env.DB.prepare("SELECT ref FROM automation_done WHERE kind = 'prod'").all<{ ref: string }>();
  const done = new Set(doneRows.results.map((r) => r.ref));
  const job = plan.jobs.find((j) => !done.has(prodJobRef(j)));
  if (!job) return;
  await setMeta(env, 'production_state', { lockUntil: now() + LOCK_MS });

  let accepted = 0;
  let rejected = 0;
  let checks = 0;
  let note: string | null = null;
  const used = new Set(plan.excludeUrls);
  const rejectionsBy = new Map<string, number>();
  let demoted = job.avoidProvider;
  try {
    for (const style of job.styles) {
      for (let attempt = 0; attempt < TRIES_PER_ALTERNATIVE && checks < MAX_CHECKS_PER_DAY; attempt++) {
        const brief = await makeBrief(env, plan, job, style + attempt * ALTERNATIVES);
        if (!brief) {
          note = 'no-brief';
          break;
        }
        const img = await makeImage(env, orderFor(plan.image, demoted), { prompt: brief.imagePrompt, stockQuery: brief.stockQuery, avoid: job.avoid, excludeUrls: [...used] });
        if (!img) {
          note = 'failed';
          break;
        }
        const isStock = STOCK_PROVIDERS.includes(img.c.providerId);
        const sourceUrl = img.attribution?.sourceUrl ?? null;
        if (sourceUrl) used.add(sourceUrl);
        const file = await readBytes(env, img.fileName);
        checks++;
        const verdict = file ? await check(env, plan.checkers, img.fileName, file.bytes, file.type, job, brief.scene) : ({ status: 'rejected', reason: 'Görsel dosyası açılamadı.' } as Check);
        if (verdict.status === 'unavailable') {
          await deleteMedia(env, img.fileName);
          throw new Pause('Görsel denetimi şu an yapılamıyor.');
        }
        const row = {
          status: verdict.status,
          file: img.fileName,
          style: isStock ? null : style,
          source: isStock ? 'stock' : 'ai',
          prompt: isStock ? `Stok araması: ${brief.stockQuery}` : brief.imagePrompt,
          note: verdict.status === 'rejected' ? verdict.reason : null,
        };
        await env.DB.prepare(
          'INSERT INTO server_pool (job_key, day_id, occ_start, status, file_name, style, source, provider_id, provider_name, model_id, author, source_url, prompt, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
          .bind(job.key, job.dayId, job.occStart, row.status, row.file, row.style, row.source, img.c.providerId, img.c.providerName, img.c.modelId, img.attribution?.author ?? null, sourceUrl, row.prompt, row.note, now())
          .run();
        if (verdict.status === 'accepted') {
          accepted++;
          break;
        }
        rejected++;
        const n = (rejectionsBy.get(img.c.providerId) ?? 0) + 1;
        rejectionsBy.set(img.c.providerId, n);
        if (n >= 2) demoted = img.c.providerId;
      }
      if (note || checks >= MAX_CHECKS_PER_DAY) break;
    }
    const imageNote = accepted > 0 ? null : note ?? `no-match:${rejected}`;
    await env.DB.prepare(
      "INSERT INTO server_pool (job_key, day_id, occ_start, status, note, created_at) VALUES (?, ?, ?, 'done', ?, ?)",
    )
      .bind(job.key, job.dayId, job.occStart, imageNote, now())
      .run();
    await env.DB.prepare("INSERT OR REPLACE INTO automation_done (kind, ref, at, result) VALUES ('prod', ?, ?, ?)").bind(prodJobRef(job), now(), `${accepted}`).run();
    await setMeta(env, 'production_last', { at: now(), ok: true, message: `${job.day.name}: ${accepted} görsel hazırlandı` });
    await setMeta(env, 'production_state', {});
  } catch (e) {
    const pause = e instanceof Pause;
    await setMeta(env, 'production_state', { pauseUntil: now() + (pause ? 30 : 10) * 60_000 });
    await setMeta(env, 'production_last', { at: now(), ok: false, message: `${job.day.name}: ${e instanceof Error ? e.message : String(e)}` });
  }
}
