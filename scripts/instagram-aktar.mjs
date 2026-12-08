// Instagram aktarımı: GitHub Actions üzerinde 10 dakikada bir çalışır (ücretsiz).
// Facebook Sayfasında yayınlanan, Agently'nin planladığı görselli gönderileri aynı görsel ve metinle
// Instagram işletme hesabında da yayınlar. Böylece uygulama kapalıyken de Instagram paylaşımı yapılır.
// Instagram'da aynı metinli gönderi zaten varsa (uygulama paylaşmışsa) yeniden paylaşılmaz.
// Müşteri verisi kullanılmaz; yalnızca Sayfada yayınlanmış gönderinin görseli ve metni okunur.
//
// Gerekli gizli değer (Settings > Secrets and variables > Actions > Secrets):
//   INSTAGRAM_AKTARIM: uygulamada Sosyal medya hesapları > Instagram > "Aktarım anahtarını kopyala" ile alınan metin
// Depo herkese açık olabilir: anahtar günlüğe (log) yazılmaz.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { findOnInstagram, imagesOf, MIRROR_SECRET_NAME, parseMirrorConfig, pickMirrorCandidates } from '../src/lib/social/igMirror.ts';

const GRAPH = 'https://graph.facebook.com/v23.0';
const STATE = process.env.IG_AKTAR_STATE ?? '.igaktar/state.json';
const KEEP_MS = 7 * 24 * 3600_000;

const cfg = parseMirrorConfig(process.env[MIRROR_SECRET_NAME]);
if (!cfg) {
  console.log(`${MIRROR_SECRET_NAME} gizli değeri yok ya da bozuk; aktarım yapılmadı. Kurulum: INSTAGRAM_AKTARIM.md`);
  process.exit(0);
}

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { done: {} };
const now = Date.now();
for (const [id, at] of Object.entries(state.done)) if (now - at > KEEP_MS) delete state.done[id];
const save = () => {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(state));
};

/** Graph isteği; hata mesajından anahtar temizlenir. */
async function graph(method, path, params = {}) {
  const body = new URLSearchParams({ ...params, access_token: cfg.token });
  const url = method === 'GET' ? `${GRAPH}/${path}?${body}` : `${GRAPH}/${path}`;
  const r = await fetch(url, method === 'GET' ? {} : { method, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(String(j.error?.message ?? `HTTP ${r.status}`).replaceAll(cfg.token, '***'));
  return j;
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

async function waitContainer(id) {
  for (let i = 0; i < 30; i++) {
    const s = await graph('GET', id, { fields: 'status_code' });
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error('Instagram görseli işleyemedi.');
    await sleep(3000);
  }
  throw new Error('Instagram görseli zamanında hazırlamadı.');
}

async function imageUrl(img) {
  if (img.photoId) {
    try {
      const j = await graph('GET', img.photoId, { fields: 'images' });
      const best = (j.images ?? []).reduce((a, b) => ((b.width ?? 0) > (a?.width ?? 0) ? b : a), null);
      if (best?.source) return best.source;
    } catch {
      // Ekteki görsel adresine dönülür.
    }
  }
  return img.src;
}

const limitCaption = (text) => {
  let n = 0;
  // Instagram hashtag sınırı (anahtardaki maxTags; yoksa 5): fazlası (sondakiler) atılır.
  const out = text.replace(/#[\p{L}\p{N}_]+/gu, (t) => (++n > (cfg.maxTags ?? 5) ? '' : t)).replace(/[ \t]{2,}/g, ' ').trim();
  return out.length > 2200 ? out.slice(0, 2200).trimEnd() : out;
};

// Uygulama kimliği verilmemişse anahtarın ait olduğu uygulama sorulur (yalnızca o uygulamanın gönderileri aktarılır).
let appId = cfg.appId;
if (!appId) {
  try {
    appId = String((await graph('GET', 'app', { fields: 'id' })).id ?? '') || null;
  } catch {
    appId = null;
  }
}
if (!appId) console.log('Uyarı: Meta uygulama kimliği bulunamadı; Sayfadaki tüm görselli gönderiler aktarılabilir.');

let posts;
try {
  const j = await graph('GET', `${cfg.pageId}/published_posts`, {
    fields: 'id,message,created_time,application{id},attachments{type,media_type,target{id},media,subattachments.limit(10){type,media_type,target{id},media}}',
    limit: '15',
  });
  posts = j.data ?? [];
} catch (e) {
  console.log(`Facebook gönderileri okunamadı: ${e.message}`);
  process.exit(1);
}

const candidates = pickMirrorCandidates(posts, { appId, done: new Set(Object.keys(state.done)) });
console.log(`${posts.length} Facebook gönderisi okundu, ${candidates.length} aktarım adayı.`);
if (candidates.length === 0) {
  save();
  process.exit(0);
}

const recent = (await graph('GET', `${cfg.igId}/media`, { fields: 'id,caption,timestamp', limit: '30' })).data ?? [];
let failed = 0;
for (const p of candidates) {
  try {
    if (findOnInstagram(p.message, recent)) {
      console.log(`${p.id}: Instagram'da zaten var, atlandı.`);
      state.done[p.id] = now;
      continue;
    }
    const urls = [];
    for (const img of imagesOf(p) ?? []) {
      const u = await imageUrl(img);
      if (u) urls.push(u);
    }
    if (urls.length === 0) {
      console.log(`${p.id}: görsel adresi alınamadı, atlandı.`);
      continue;
    }
    const caption = limitCaption(p.message);
    let creation;
    if (urls.length > 1) {
      const children = [];
      for (const u of urls) children.push(String((await graph('POST', `${cfg.igId}/media`, { image_url: u, is_carousel_item: 'true' })).id));
      for (const c of children) await waitContainer(c);
      creation = String((await graph('POST', `${cfg.igId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption })).id);
    } else {
      creation = String((await graph('POST', `${cfg.igId}/media`, { image_url: urls[0], caption })).id);
    }
    await waitContainer(creation);
    const media = String((await graph('POST', `${cfg.igId}/media_publish`, { creation_id: creation })).id);
    state.done[p.id] = now;
    recent.unshift({ id: media, caption });
    console.log(`${p.id}: Instagram'da yayınlandı (${urls.length} görsel).`);
  } catch (e) {
    failed++;
    console.log(`${p.id}: aktarılamadı: ${e.message}`);
  }
  save();
}
save();
if (failed > 0) process.exit(1);
