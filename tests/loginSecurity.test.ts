import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccessVerifier, isValidTeamDomain } from '../server/src/access';
import { deviceLabel } from '../server/src/device';
import { buildMime, encodeHeader } from '../server/src/mime';

const TEAM = 'https://ornek.cloudflareaccess.com';
const AUD = 'aud-123';
const b64u = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url');

async function setup() {
  const kp = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
  const fetchFn = (async () => new Response(JSON.stringify({ keys: [jwk] }))) as unknown as typeof fetch;
  const sign = async (claims: Record<string, unknown>, kid = 'k1') => {
    const h = b64u(Buffer.from(JSON.stringify({ alg: 'RS256', kid })));
    const p = b64u(Buffer.from(JSON.stringify(claims)));
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${h}.${p}`));
    return `${h}.${p}.${b64u(sig)}`;
  };
  return { verify: createAccessVerifier({ teamDomain: TEAM, aud: AUD }, fetchFn), sign };
}

test('Access: geçerli imza e-postayı döndürür; sahte, süresi dolmuş, yanlış AUD reddedilir', async () => {
  const { verify, sign } = await setup();
  const now = Date.now();
  const exp = Math.floor(now / 1000) + 600;
  assert.equal(await verify(await sign({ iss: TEAM, aud: [AUD], exp, email: 'Kisi@Ornek.com' }), now), 'kisi@ornek.com');
  await assert.rejects(verify(await sign({ iss: TEAM, aud: ['baska'], exp, email: 'a@b.co' }), now));
  await assert.rejects(verify(await sign({ iss: 'https://kotu.cloudflareaccess.com', aud: [AUD], exp, email: 'a@b.co' }), now));
  await assert.rejects(verify(await sign({ iss: TEAM, aud: [AUD], exp: Math.floor(now / 1000) - 3600, email: 'a@b.co' }), now));
  await assert.rejects(verify(await sign({ iss: TEAM, aud: [AUD], exp }), now)); // hizmet anahtarı: e-posta yok
  const good = await sign({ iss: TEAM, aud: [AUD], exp, email: 'a@b.co' });
  const [h, , s] = good.split('.');
  const forged = `${h}.${b64u(Buffer.from(JSON.stringify({ iss: TEAM, aud: [AUD], exp, email: 'saldirgan@x.co' })))}.${s}`;
  await assert.rejects(verify(forged, now));
  await assert.rejects(verify('a.b', now));
  assert.equal(isValidTeamDomain('https://evil.com'), false);
  assert.throws(() => createAccessVerifier({ teamDomain: 'https://evil.com', aud: AUD }));
});

test('cihaz etiketi tarayıcı ve sistemi ayırır', () => {
  assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'), 'Safari / iPhone');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge / Windows');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'), 'Chrome / Windows');
});

test('uyarı e-postası: Türkçe konu kodlanır, adres doğrulanır', () => {
  const raw = buildMime({ from: 'agently@ornek.net', to: 'teklif@ornek.net', subject: 'Agently güvenlik: Yeni cihazdan giriş', text: 'Şüpheli giriş' }, new Date(0), 'id1');
  assert.match(raw, /^From: Agently <agently@ornek\.net>\r\n/);
  assert.match(raw, /Subject: =\?UTF-8\?B\?/);
  assert.ok(!raw.includes('Şüpheli'));
  assert.equal(encodeHeader('abc'), 'abc');
  assert.throws(() => buildMime({ from: 'x', to: 'teklif@ornek.net', subject: 's', text: 't' }, new Date(0), 'id'));
  assert.throws(() => buildMime({ from: 'a@ornek.net', to: 'b@ornek.net\r\nBcc: c@x.co', subject: 's', text: 't' }, new Date(0), 'id'));
});
