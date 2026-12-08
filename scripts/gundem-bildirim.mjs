// Gündem bildirimi: GitHub Actions üzerinde saatte bir çalışır (ücretsiz).
// Google'ın Türkiye gündem listesini ve Google Haberler aramalarını (şehir, şehit, okul/kar tatili,
// hava/afet) okur; yeni ve önemli konuları telefonlara Expo bildirim servisi ile gönderir.
// Müşteri verisi kullanılmaz.
//
// Gerekli gizli değer (Settings > Secrets and variables > Actions > Secrets):
//   EXPO_PUSH_TOKENS: uygulamadaki Gündem ekranından kopyalanan kimlikler (virgül ya da satırla ayrılmış)
// İsteğe bağlı değişkenler (Settings > Secrets and variables > Actions > Variables):
//   GUNDEM_SEHIR: şehir (varsayılan Ankara)
//   GUNDEM_KONULAR: virgülle konular (ulke,sehir,sehit,tatil,hava,spor,kultur; varsayılan hepsi)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_TREND_PREFS, isQuietHour, newsFeeds, parseNewsRss, parseTrendsRss, pickNewsAlerts, pickNotable, pickPopAlerts, trafficLabel, TRENDS_URL } from '../src/lib/trends.ts';

const STATE = process.env.GUNDEM_STATE ?? '.gundem/state.json';
const KEEP_MS = 3 * 24 * 3600_000;

const tokens = (process.env.EXPO_PUSH_TOKENS ?? '')
  .split(/[\s,]+/)
  .map((t) => t.trim())
  .filter((t) => /^Expo(nent)?PushToken\[.+\]$/.test(t));

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { seen: {} };
const now = Date.now();
for (const [id, at] of Object.entries(state.seen)) if (now - at > KEEP_MS) delete state.seen[id];

const prefs = {
  city: (process.env.GUNDEM_SEHIR ?? '').trim() || DEFAULT_TREND_PREFS.city,
  topics: process.env.GUNDEM_KONULAR ? process.env.GUNDEM_KONULAR.split(',').map((x) => x.trim()).filter(Boolean) : DEFAULT_TREND_PREFS.topics,
};
const get = async (url) => {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (gundem-bildirim)' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
};

let trends = [];
try {
  trends = parseTrendsRss(await get(TRENDS_URL));
} catch (e) {
  console.log(`Google gündem listesi alınamadı: ${e.message}`);
}
const news = [];
for (const f of newsFeeds(prefs)) {
  if (f.topic === 'ulke' || f.topic === 'sehir' || f.topic === 'kultur') continue; // Bildirim yalnızca önemli türler için.
  try {
    news.push(...parseNewsRss(await get(f.url), f, prefs.city));
  } catch (e) {
    console.log(`${f.topic} haberleri alınamadı: ${e.message}`);
  }
}
console.log(`Gündemde ${trends.length} konu, ${news.length} ilgili haber (${prefs.city}).`);

const at = new Date();
const seen = new Set(Object.keys(state.seen));
const alerts = pickNewsAlerts(news, prefs, seen, at).filter((a) => !isQuietHour(at, a.item.kind));
const trendAlerts = isQuietHour(at) || !prefs.topics.includes('ulke') ? [] : pickNotable(trends, seen).filter((t) => t.kind !== 'kultur' && (prefs.topics.includes('spor') || t.kind !== 'spor'));
// Popüler kültür (oyun, film, dizi, konser, viral): günde en fazla bir kez, uygulamada 3 paylaşım fikri hazırlanır.
const popAlerts = isQuietHour(at) || !prefs.topics.includes('kultur') ? [] : pickPopAlerts(trends, seen);
const LABEL = { tatil: 'Okul tatili', sehit: 'Şehit haberi', afet: `${prefs.city}: hava/afet` };
const items = [
  ...alerts.map((a) => ({ key: a.key, title: `${LABEL[a.key.split(':')[0]]}: ${a.item.title}`.slice(0, 120), body: `${a.item.newsSource ? `${a.item.newsSource}. ` : ''}Dokunun, paylaşım hazırlayalım.` })),
  ...popAlerts.map((t) => ({ key: `kultur:${t.id}`, also: t.id, title: `Bugün gündemde ${t.title}`.slice(0, 120), body: 'Sigortayla bağlayan 3 paylaşım fikri hazırlamak için dokunun.', url: `/gundem?fikir=${encodeURIComponent(t.id)}` })),
  ...trendAlerts.map((t) => ({ key: t.id, title: `Gündem: ${t.title}`, body: `${t.newsTitle || trafficLabel(t.traffic)}. Dokunun, paylaşım hazırlayalım.` })),
].slice(0, 4);

{
  const fresh = items;
  if (fresh.length === 0) console.log(isQuietHour(at) ? 'Gece saatleri ya da yeni önemli konu yok.' : 'Yeni önemli konu yok.');
  if (fresh.length > 0 && tokens.length === 0) console.log('EXPO_PUSH_TOKENS tanımlı değil; bildirim gönderilemedi.');
  if (fresh.length > 0 && tokens.length > 0) {
    const messages = fresh.flatMap((t) =>
      tokens.map((to) => ({
        to,
        sound: 'default',
        title: t.title,
        body: t.body,
        data: { url: t.url ?? '/gundem' },
      })),
    );
    const r = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
    });
    const out = await r.json().catch(() => null);
    const errors = (out?.data ?? []).filter((d) => d.status !== 'ok');
    console.log(`${messages.length} bildirim gönderildi, ${errors.length} hata.`, errors.length ? JSON.stringify(errors) : '');
    for (const t of fresh) {
      state.seen[t.key] = Date.now();
      if (t.also) state.seen[t.also] = Date.now();
    }
  }
}

const dir = STATE.slice(0, STATE.lastIndexOf('/'));
if (dir) await import('node:fs').then((fs) => fs.mkdirSync(dir, { recursive: true }));
writeFileSync(STATE, JSON.stringify(state));
