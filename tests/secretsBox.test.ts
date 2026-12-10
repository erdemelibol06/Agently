import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { checkBackup, BACKUP_APP } from '../src/lib/backup';
import { fromB64, isSecretsBox, openSecrets, sealSecrets, toB64 } from '../src/lib/secretsBox';

const rnd = (n: number) => new Uint8Array(randomBytes(n));
const payload = { keys: { ai_key_gemini: 'AIza-test', secret_meta_page_token: 'EAAG-test' }, settings: { social_meta: '{"pageId":"1"}' } };

describe('secretsBox', () => {
  it('base64 gidiş-dönüş', () => {
    for (const n of [0, 1, 2, 3, 4, 31, 100]) {
      const u = rnd(n);
      assert.deepEqual(fromB64(toB64(u)), u);
      assert.equal(toB64(u), Buffer.from(u).toString('base64'));
    }
  });

  it('doğru parolayla açılır, dosyada düz metin yoktur', () => {
    const box = sealSecrets(payload, 'güçlü-parola-1', rnd, 10_000);
    assert.ok(isSecretsBox(box));
    assert.ok(!JSON.stringify(box).includes('AIza-test'));
    assert.deepEqual(openSecrets(box, 'güçlü-parola-1'), payload);
  });

  it('yanlış parola ve değiştirilmiş dosya reddedilir', () => {
    const box = sealSecrets(payload, 'güçlü-parola-1', rnd, 10_000);
    assert.throws(() => openSecrets(box, 'yanlis-parola'), /Parola yanlış/);
    const d = fromB64(box.data);
    d[0] ^= 1;
    assert.throws(() => openSecrets({ ...box, data: toB64(d) }, 'güçlü-parola-1'), /Parola yanlış/);
  });

  it('kısa parola kabul edilmez', () => {
    assert.throws(() => sealSecrets(payload, 'kisa', rnd, 10_000), /en az 8/);
  });

  it('checkBackup geçerli kutuyu tutar, bozuk kutuyu atar', () => {
    const box = sealSecrets(payload, 'güçlü-parola-1', rnd, 10_000);
    const base = { app: BACKUP_APP, format: 2, schema: 1, createdAt: 'x', tables: {}, media: {} };
    const ok = checkBackup({ ...base, secrets: box }, 99);
    assert.ok(ok.ok && ok.backup.secrets);
    const bad = checkBackup({ ...base, secrets: { v: 1, kdf: 'x' } }, 99);
    assert.ok(bad.ok && bad.backup.secrets === undefined);
  });
});
