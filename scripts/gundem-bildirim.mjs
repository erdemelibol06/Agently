// Gündem bildirimi: GitHub Actions üzerinde saatte bir çalışır (ücretsiz).
// Google'ın Türkiye gündem listesini okur, yeni ve öne çıkan konuları
// telefonlara Expo bildirim servisi ile gönderir. Müşteri verisi kullanılmaz.
//
// Gerekli gizli değer (Settings > Secrets and variables > Actions):
//   EXPO_PUSH_TOKENS: uygulamadaki Gündem ekranından kopyalanan kimlikler (virgül ya da satırla ayrılmış)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isQuietHour, parseTrendsRss, pickNotable, trafficLabel, TRENDS_URL } from '../src/lib/trends.ts';

const STATE = process.env.GUNDEM_STATE ?? '.gundem/state.json';
const KEEP_MS = 3 * 24 * 3600_000;

const tokens = (process.env.EXPO_PUSH_TOKENS ?? '')
  .split(/[\s,]+/)
  .map((t) => t.trim())
  .filter((t) => /^Expo(nent)?PushToken\[.+\]$/.test(t));

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { seen: {} };
const now = Date.now();
for (const [id, at] of Object.entries(state.seen)) if (now - at > KEEP_MS) delete state.seen[id];

const res = await fetch(TRENDS_URL, { headers: { 'User-Agent': 'Mozilla/5.0 (gundem-bildirim)' } });
if (!res.ok) throw new Error(`Gündem alınamadı: HTTP ${res.status}`);
const trends = parseTrendsRss(await res.text());
console.log(`Gündemde ${trends.length} konu.`);

if (isQuietHour(new Date())) {
  console.log('Gece saatleri: bildirim gönderilmedi (sabah tekrar denenecek).');
} else {
  const fresh = pickNotable(trends, new Set(Object.keys(state.seen)));
  if (fresh.length === 0) console.log('Yeni öne çıkan konu yok.');
  if (fresh.length > 0 && tokens.length === 0) console.log('EXPO_PUSH_TOKENS tanımlı değil; bildirim gönderilemedi.');
  if (fresh.length > 0 && tokens.length > 0) {
    const messages = fresh.flatMap((t) =>
      tokens.map((to) => ({
        to,
        sound: 'default',
        title: `Gündem: ${t.title}`,
        body: `${t.newsTitle || trafficLabel(t.traffic)}. Dokunun, paylaşım hazırlayalım.`,
        data: { url: '/gundem' },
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
    for (const t of fresh) state.seen[t.id] = now;
  }
}

const dir = STATE.slice(0, STATE.lastIndexOf('/'));
if (dir) await import('node:fs').then((fs) => fs.mkdirSync(dir, { recursive: true }));
writeFileSync(STATE, JSON.stringify(state));
