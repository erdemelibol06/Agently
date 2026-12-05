/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkedText, costOf, formatUsd, perImageText } from '../src/lib/ai/pricing';
import type { ProviderConfig } from '../src/lib/ai/types';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('../src/config/aiModels.json');

describe('ücretli model fiyatları', () => {
  it('biçimler', () => {
    assert.equal(formatUsd(0.041), '$0,041');
    assert.equal(formatUsd(0.06), '$0,06');
    assert.equal(formatUsd(0.134), '$0,13');
    assert.equal(formatUsd(2.68), '$2,68');
    const base = { currency: 'USD' as const, setting: '', checkedAt: '2026-12', url: '' };
    assert.equal(perImageText({ ...base, perImage: 0.06, min: 0.04, max: 0.08 }), '$0,04–0,08 (genelde $0,06)');
    assert.equal(perImageText({ ...base, perImage: 0.045, min: 0.03 }), '$0,03–0,045');
    assert.equal(costOf({ ...base, perImage: 0.06, max: 0.08 }, 20), 1.6);
    assert.equal(checkedText({ ...base, perImage: 1 }), 'Aralık 2026');
  });

  it('her ücretli hizmetin fiyatı ve fiyat sayfası var', () => {
    const paid = (config.providers as ProviderConfig[]).filter((p) => p.paid);
    assert.ok(paid.length >= 8);
    for (const p of paid) {
      assert.ok(p.pricing && p.pricing.perImage > 0 && p.pricing.perImage < 1, p.id);
      assert.match(p.pricing!.url, /^https:\/\//);
    }
  });
});
