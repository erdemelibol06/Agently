/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildSceneTrRequest, looksTurkish, parseSceneTr } from '../src/lib/productPrompts';

describe('Sahnelerin Türkçesi', () => {
  it('istek sahneleri sırasıyla JSON olarak gönderir', () => {
    const r = buildSceneTrRequest(['a car', 'a house']);
    assert.equal(r.user, '["a car","a house"]');
    assert.ok(r.json);
  });
  it('yanıt: sayı tutarsa dizi, tutmazsa boş', () => {
    assert.deepEqual(parseSceneTr('```json\n{"tr": ["bir araba", "bir ev"]}\n```', 2), ['bir araba', 'bir ev']);
    assert.deepEqual(parseSceneTr('{"tr": ["bir araba"]}', 2), []);
    assert.deepEqual(parseSceneTr('bozuk', 1), []);
  });
  it('Türkçe yazılmış sahne çevrilmez', () => {
    assert.ok(looksTurkish('bir aile arkadan görünüyor'));
    assert.ok(!looksTurkish('a family seen from behind at night'));
  });
});
