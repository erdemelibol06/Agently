/**
 * Sunucudan LinkedIn paylaşımı: uygulamanın bildirdiği planlı içerikler saati gelince (telefon ve bilgisayar
 * kapalıyken de) kişisel profilde yayınlanır. Anahtar ve sıra şifreli saklanır. Her iş tek kez yapılır: uygulama
 * aynı içeriği kendisi yayınlamadan önce "claim" ile sunucuya sorar; yalnızca biri yayınlar.
 */
import { dueLiJobs, liJobRef, parseLiQueue, type LiJob, type LiQueue } from '../../src/lib/social/linkedinQueue';
import { linkedinErrorText, linkedinPostUrl, linkedinVersion } from '../../src/lib/social/linkedin';
import { getMeta, setMeta } from './automation';
import { readMediaBytes } from './media';
import { decryptSecret, encryptSecret, json, now, type Env } from './util';

const SECRET = 'automation_li';
const API = 'https://api.linkedin.com/rest';
const KEEP_MS = 30 * 24 * 3600_000;

async function getQueue(env: Env): Promise<LiQueue | null> {
  const r = await env.DB.prepare('SELECT box FROM secrets WHERE name = ?').bind(SECRET).first<{ box: string }>();
  if (!r) return null;
  try {
    return parseLiQueue(JSON.parse(await decryptSecret(env, r.box, 'secret:' + SECRET)));
  } catch {
    return null;
  }
}

/** Bir işi sahiplenir: daha önce kimse yapmadıysa true (atomik). */
async function claim(env: Env, ref: string, by: string): Promise<boolean> {
  const r = await env.DB.prepare("INSERT INTO automation_done (kind, ref, at, result) VALUES ('li', ?, ?, ?) ON CONFLICT(kind, ref) DO NOTHING").bind(ref, now(), by).run();
  return (r.meta.changes ?? 0) > 0;
}

export async function handleLinkedIn(env: Env, req: Request, path: string): Promise<Response | null> {
  if (path === '/api/automation/linkedin' && req.method === 'PUT') {
    const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (body?.enabled === false) {
      await env.DB.prepare('DELETE FROM secrets WHERE name = ?').bind(SECRET).run();
      return json({ ok: true, enabled: false });
    }
    const q = parseLiQueue(body);
    const raw = JSON.stringify(q);
    if (!q || raw.length > 900_000) return json({ error: 'Geçersiz sıra' }, 400);
    await env.DB.prepare('INSERT INTO secrets (name, box, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET box = excluded.box, updated_at = excluded.updated_at')
      .bind(SECRET, await encryptSecret(env, raw, 'secret:' + SECRET), now())
      .run();
    return json({ ok: true, enabled: true, jobs: q.jobs.length });
  }
  if (path === '/api/automation/linkedin' && req.method === 'GET') {
    const since = now() - KEEP_MS;
    const rows = await env.DB.prepare("SELECT ref, at, result FROM automation_done WHERE kind = 'li' AND at > ?").bind(since).all<{ ref: string; at: number; result: string | null }>();
    const results = rows.results.map((r) => {
      const [postId, at] = r.ref.split('|').map(Number);
      const res = r.result ?? '';
      return { postId, at, doneAt: r.at, by: res === 'app' ? 'app' : 'server', url: res.startsWith('https://') ? res : null, error: res.startsWith('hata:') ? res.slice(5).trim() : null, pending: res === 'sunucu' };
    });
    return json({ enabled: !!(await getQueue(env)), results, last: await getMeta(env, 'automation_li_last') });
  }
  // Uygulama yayınlamadan önce: sunucu bu işi yaptı mı / yapıyor mu? Yapmadıysa uygulamaya bırakılır.
  const m = path.match(/^\/api\/automation\/linkedin\/claim\/(\d+)\/(\d+)$/);
  if (m && req.method === 'POST') {
    const ref = `${m[1]}|${m[2]}`;
    if (await claim(env, ref, 'app')) return json({ ok: true });
    const r = await env.DB.prepare("SELECT result FROM automation_done WHERE kind = 'li' AND ref = ?").bind(ref).first<{ result: string | null }>();
    // Uygulama daha önce sahiplenmişse (ör. yayın hatası sonrası yeniden deneme) yine uygulamanındır.
    return json({ ok: r?.result === 'app', result: r?.result ?? null });
  }
  return null;
}

class LiError extends Error {}

async function rest(token: string, path: string, body: unknown): Promise<Response> {
  for (let back = 1; back <= 4; back++) {
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'LinkedIn-Version': linkedinVersion(new Date(), back), 'X-Restli-Protocol-Version': '2.0.0' },
      body: JSON.stringify(body),
    });
    if (res.ok) return res;
    const j = await res.clone().json().catch(() => null);
    if (!(res.status === 426 || /version/i.test(JSON.stringify(j ?? '')))) throw new LiError(linkedinErrorText(res.status, j));
  }
  throw new LiError('LinkedIn API sürümü kabul edilmedi.');
}

async function publish(env: Env, q: LiQueue, job: LiJob): Promise<string | null> {
  const owner = `urn:li:person:${q.sub}`;
  const images: string[] = [];
  for (const f of job.files) {
    const bytes = await readMediaBytes(env, f);
    if (!bytes) throw new LiError(`Görsel sunucuda yok (${f}). Uygulamayı açıp eşitleyin.`);
    const init = (await (await rest(q.token, '/images?action=initializeUpload', { initializeUploadRequest: { owner } })).json()) as { value?: { uploadUrl?: string; image?: string } };
    if (!init.value?.uploadUrl || !init.value.image) throw new LiError('LinkedIn görsel yükleme adresi vermedi.');
    const put = await fetch(init.value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${q.token}`, 'Content-Type': 'image/jpeg' }, body: bytes });
    if (!put.ok) throw new LiError(`Görsel LinkedIn'e yüklenemedi (kod ${put.status}).`);
    images.push(init.value.image);
  }
  const content = images.length > 1 ? { multiImage: { images: images.map((id) => ({ id, altText: job.alt })) } } : { media: { id: images[0], altText: job.alt } };
  const res = await rest(q.token, '/posts', {
    author: owner,
    commentary: job.commentary,
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    content,
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  });
  const urn = res.headers.get('x-restli-id');
  return urn ? linkedinPostUrl(urn) : null;
}

/** Cron: saati gelen LinkedIn paylaşımları. */
export async function linkedinCron(env: Env): Promise<void> {
  await env.DB.prepare("DELETE FROM automation_done WHERE kind = 'li' AND at < ?").bind(now() - KEEP_MS).run();
  const q = await getQueue(env);
  if (!q) return;
  const rows = await env.DB.prepare("SELECT ref FROM automation_done WHERE kind = 'li'").all<{ ref: string }>();
  const due = dueLiJobs(q.jobs, now(), new Set(rows.results.map((r) => r.ref)));
  let ok = 0;
  let message = '';
  for (const job of due) {
    const ref = liJobRef(job);
    if (!(await claim(env, ref, 'sunucu'))) continue;
    let result: string;
    try {
      result = (await publish(env, q, job)) ?? 'https://www.linkedin.com/feed/';
      ok++;
    } catch (e) {
      result = `hata: ${e instanceof Error ? e.message : String(e)}`.replaceAll(q.token, '***');
      message = result.slice(5).trim();
    }
    await env.DB.prepare("UPDATE automation_done SET result = ?, at = ? WHERE kind = 'li' AND ref = ?").bind(result.slice(0, 500), now(), ref).run();
  }
  if (due.length) await setMeta(env, 'automation_li_last', { at: now(), ok: !message, message: message || `${ok} gönderi LinkedIn'de yayınlandı` });
}
