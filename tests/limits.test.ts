/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { effectiveModel, monthlyExhausted, monthlyUsed, parseLimitInput, parseLimits } from '../src/lib/ai/limits';
import type { SpendRow } from '../src/lib/ai/spend';

describe('kullanım sınırları', () => {
  it('ayar okunur, boş sınırlar atılır', () => {
    assert.deepEqual(parseLimits('{"fal":{"daily":5,"monthly":100},"x":{"daily":null},"y":{"daily":-2}}'), { fal: { daily: 5, monthly: 100 } });
    assert.deepEqual(parseLimits('bozuk'), {});
    assert.equal(parseLimitInput(' 25 '), 25);
    assert.equal(parseLimitInput(''), null);
    assert.equal(parseLimitInput('abc'), null);
  });
  it('günlük sınır modele uygulanır', () => {
    const m = { id: 'm', kind: 'image' as const, dailyLimit: 20, reset: 'utc' as const };
    assert.equal(effectiveModel(m, { daily: 3, monthly: null }).dailyLimit, 3);
    assert.equal(effectiveModel(m, { daily: null, monthly: 10 }).dailyLimit, 20);
    assert.equal(effectiveModel(m, undefined).dailyLimit, 20);
  });
  it('aylık sınır tüm istekleri sayar', () => {
    const rows: SpendRow[] = [
      { providerId: 'fal', modelId: 'a', month: '2026-12', kind: 'image', ok: 4, failed: 1, cost: 0.1 },
      { providerId: 'fal', modelId: 'a', month: '2026-11', kind: 'image', ok: 50, failed: 0, cost: 1 },
      { providerId: 'gemini', modelId: 'b', month: '2026-12', kind: 'text', ok: 9, failed: 0, cost: 0 },
    ];
    assert.equal(monthlyUsed(rows, 'fal', '2026-12'), 5);
    assert.ok(monthlyExhausted(rows, 'fal', '2026-12', { daily: null, monthly: 5 }));
    assert.ok(!monthlyExhausted(rows, 'fal', '2026-12', { daily: null, monthly: 6 }));
    assert.ok(!monthlyExhausted(rows, 'fal', '2026-12', undefined));
  });
});
