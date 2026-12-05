import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hostOfBaseUrl, normalizeBaseUrl } from '../src/lib/ai/custom';

test('özel hizmet adresi sadeleştirilir', () => {
  assert.equal(normalizeBaseUrl(' https://api.ornek.com/v1/ '), 'https://api.ornek.com/v1');
  assert.equal(normalizeBaseUrl('https://API.Ornek.com/v1/chat/completions'), 'https://api.ornek.com/v1');
  assert.equal(normalizeBaseUrl('https://api.ornek.com'), 'https://api.ornek.com');
  assert.equal(hostOfBaseUrl('https://api.ornek.com/v1'), 'api.ornek.com');
});

test('güvensiz adresler reddedilir', () => {
  for (const bad of ['http://api.ornek.com/v1', 'api.ornek.com/v1', 'https://user:pass@api.ornek.com/v1', 'https://localhost/v1', 'https://192.168.1.5/v1', 'https://ornek', 'ftp://x.com', '']) {
    assert.throws(() => normalizeBaseUrl(bad), Error, bad);
  }
  assert.equal(hostOfBaseUrl('http://x.com'), null);
});

test('özel hizmet varsayılan olarak kapalı ve sıranın en sonunda', () => {
  const cfg = JSON.parse(readFileSync(new URL('../src/config/aiModels.json', import.meta.url), 'utf8'));
  const p = cfg.providers.find((x: { id: string }) => x.id === 'custom');
  assert.ok(p);
  assert.equal(p.defaultEnabled, false);
  assert.equal(cfg.defaultOrder.text.at(-1), 'custom');
  assert.deepEqual(p.keyFields.map((f: { id: string }) => f.id), ['baseUrl', 'apiKey', 'model']);
});
