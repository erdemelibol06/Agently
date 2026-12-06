/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { applyCampaign, campaignAt, campaignsInRange, nextCampaignDate, type Campaign } from '../src/lib/campaigns';
import { buildProductTextRequest, productOccurrence, topicsOf, type ProductConfig } from '../src/lib/products';
import { findBannedPhrases } from '../src/lib/ai/prompts';

const LIST: Campaign[] = JSON.parse(readFileSync(new URL('../src/config/donemselKampanyalar.json', import.meta.url), 'utf8')).campaigns;
const CFG: ProductConfig = JSON.parse(readFileSync(new URL('../src/config/sigortaUrunleri.json', import.meta.url), 'utf8'));
const DAYS: { rule: { type: string; month?: number; day?: number } }[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;

describe('dönemsel kampanyalar', () => {
  it('her kampanyanın ürünü ve konusu bilgi tabanında var; yasaklı ifade yok', () => {
    for (const c of LIST) {
      const p = CFG.products.find((x) => x.id === c.product);
      assert.ok(p, c.id);
      assert.ok(topicsOf(p!).includes(c.topic), `${c.id} konusu`);
      assert.deepEqual(findBannedPhrases(`${c.title} ${c.context}`), [], c.id);
    }
    assert.equal(new Set(LIST.map((c) => c.id)).size, LIST.length);
  });

  it('sabit tarihli özel günlerle aynı güne düşmez', () => {
    const fixed = new Set(DAYS.filter((d) => d.rule.type === 'fixed').map((d) => `${d.rule.month}-${d.rule.day}`));
    for (const c of LIST) assert.ok(!fixed.has(`${c.month}-${c.day}`), c.id);
  });

  it('aralık: yıl sınırı ve kapatılan kampanyalar', () => {
    const r = campaignsInRange(LIST, '2026-12-20', '2027-01-31');
    assert.deepEqual(r.map((x) => x.date), ['2027-01-12', '2027-01-26']);
    assert.deepEqual(campaignsInRange(LIST, '2026-12-20', '2027-01-31', ['kis-isyeri']).map((x) => x.campaign.id), ['yeni-yil-saglik']);
    assert.equal(nextCampaignDate(LIST.find((c) => c.id === 'kis-kasko')!, '2026-12-06'), '2027-11-15');
  });

  it('ürün içeriği kampanya başlığıyla adlandırılır, metin istemi dönemi içerir', () => {
    const kasko = CFG.products.find((p) => p.id === 'kasko')!;
    const c = campaignAt(LIST, 'kasko', 'ipucu', '2026-11-15')!;
    assert.equal(c.id, 'kis-kasko');
    assert.equal(campaignAt(LIST, 'kasko', 'ipucu', '2026-11-16'), null);
    const o = applyCampaign(productOccurrence(CFG, kasko, 'ipucu', '2026-11-15'), c, kasko.short);
    assert.equal(o.headline, 'Kışa hazırlık');
    assert.match(o.name, /Kışa hazırlık · /);
    assert.ok(o.dayId.endsWith('kasko.ipucu'));
    const req = buildProductTextRequest(CFG, kasko, 'ipucu', 'Acente', undefined, undefined, c.context);
    assert.match(req.user, /Dönem: Kış yaklaşıyor/);
    assert.match(req.user, /yeni bilgi ekleme/);
  });
});
