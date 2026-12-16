import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes, createVerify } from 'node:crypto';
import { createRequire } from 'node:module';
import { b64u, encryptPayload, generateVapidKeys, isPushEndpoint, vapidAuth, fromB64u } from '../server/src/webpush';

const ece = createRequire(import.meta.url)('http_ece');

test('aes128gcm: başka bir uygulama (http_ece) şifreli bildirimi çözebiliyor', async () => {
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const auth = randomBytes(16);
  const msg = JSON.stringify({ title: 'Paylaşım saati', body: 'Sigorta Sözlüğü · Teminat', url: '/hazir/3' });
  const body = await encryptPayload(new TextEncoder().encode(msg), b64u(ua.getPublicKey()), b64u(auth));
  const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: auth });
  assert.equal(plain.toString('utf8'), msg);
});

test('geçersiz abonelik anahtarı reddedilir', async () => {
  await assert.rejects(encryptPayload(new Uint8Array([1]), b64u(new Uint8Array(10)), b64u(new Uint8Array(16))));
});

test('VAPID imzası doğrulanabiliyor ve aud push servisinin kökü', async () => {
  const keys = await generateVapidKeys();
  assert.equal(fromB64u(keys.publicKey).length, 65);
  const h = await vapidAuth(keys, 'https://web.push.apple.com/abc/def', 'https://ornek.workers.dev', 1_000_000);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
  assert.ok(m);
  const claims = JSON.parse(Buffer.from(fromB64u(m[2])).toString());
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.exp, 1_000_000 + 12 * 3600);
  // İmza: r||s (64 bayt) → node için DER yerine ieee-p1363 ile doğrula
  const { createPublicKey } = await import('node:crypto');
  const pub = createPublicKey({ key: { ...keys.privateJwk, d: undefined, key_ops: undefined } as never, format: 'jwk' });
  const v = createVerify('SHA256');
  v.update(`${m[1]}.${m[2]}`);
  assert.ok(v.verify({ key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(fromB64u(m[3]))));
});

test('yalnızca bilinen push servisleri', () => {
  assert.ok(isPushEndpoint('https://web.push.apple.com/QW'));
  assert.ok(isPushEndpoint('https://fcm.googleapis.com/fcm/send/x'));
  assert.ok(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x'));
  assert.ok(!isPushEndpoint('https://evil.example.com/x'));
  assert.ok(!isPushEndpoint('http://web.push.apple.com/x'));
  assert.ok(!isPushEndpoint('https://web.push.apple.com.evil.com/x'));
});

import { duePosts, emptyDays, planWarning, postsFromSnapshot, reminderRef, trDate, trTime } from '../server/src/reminders';

test('Türkiye saati dönüşümü', () => {
  assert.equal(trTime('2026-12-23T10:00'), Date.UTC(2026, 11, 23, 7, 0));
  assert.ok(Number.isNaN(trTime('')));
  assert.deepEqual(trDate(Date.UTC(2026, 11, 23, 22, 30)), { date: '2026-12-24', hour: 1, minute: 30 });
});

test('paylaşım saati gelen içerik bir kez bildirilir', () => {
  const posts = [
    { id: 1, name: 'A', at: '2026-12-23T10:00', status: 'ready' },
    { id: 2, name: 'B', at: '2026-12-23T10:00', status: 'shared' },
    { id: 3, name: 'C', at: '2026-12-23T11:00', status: 'ready' },
  ];
  const now = Date.UTC(2026, 11, 23, 7, 5);
  assert.deepEqual(duePosts(posts, now, new Set()).map((p) => p.id), [1]);
  assert.deepEqual(duePosts(posts, now, new Set([reminderRef(posts[0])])), []);
  // Çok geç (sunucu kapalıydı): eski bildirim atılmaz
  assert.deepEqual(duePosts(posts, now + 3 * 3600_000, new Set()).map((p) => p.id), []);
});

test('boş günler ve sabah uyarısı', () => {
  const now = Date.UTC(2026, 11, 23, 6, 0); // 23 Aralık 09:00 TR
  const posts = [
    { id: 1, name: 'A', at: '2026-12-23T10:00', status: 'ready' },
    { id: 2, name: 'B', at: '2026-12-24T10:00', status: 'ready' },
    { id: 3, name: 'C', at: '2026-12-25T10:00', status: 'ready' },
  ];
  assert.equal(planWarning(posts, now), null);
  assert.equal(emptyDays(posts, now).length, 4);
  const w = planWarning(posts.slice(0, 1), now)!;
  assert.match(w.body, /24 Aralık, 25 Aralık için planlı paylaşım yok/);
});

test('anlık görüntüden içerikler', () => {
  const p = postsFromSnapshot({ tables: { posts: [{ id: '4', name: 'X', scheduled_at: '2026-12-23T10:00', status: 'ready' }, { id: 'a', scheduled_at: '' }] } });
  assert.deepEqual(p, [{ id: 4, name: 'X', at: '2026-12-23T10:00', status: 'ready' }]);
  assert.deepEqual(postsFromSnapshot(null), []);
});
