/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { engagement, isStale, parseFbFields, parseIgFields, parseInsight, reach, summarize, templateWeights, type PostStat, type StatRow } from '../src/lib/social/stats';
import { DEFAULT_TEMPLATE_PREFS, defaultTemplateFor } from '../src/lib/templates/templates';

const stat = (p: Partial<PostStat>): PostStat => ({ fbReactions: null, fbComments: null, fbShares: null, fbReach: null, igLikes: null, igComments: null, igReach: null, fetchedAt: '2026-12-01T00:00:00Z', ...p });
const row = (id: number, template: string | null, score: number, category = 'genel', month = '2026-11'): StatRow => ({
  postId: id,
  name: `P${id}`,
  template,
  category,
  scheduledAt: `${month}-10T10:00`,
  stat: stat({ fbReactions: score }),
});

describe('paylaşım performansı', () => {
  it('Graph yanıtları okunur', () => {
    assert.deepEqual(parseFbFields({ reactions: { data: [], summary: { total_count: 12 } }, comments: { summary: { total_count: 3 } }, shares: { count: 2 } }), { reactions: 12, comments: 3, shares: 2 });
    assert.deepEqual(parseFbFields({ reactions: { summary: { total_count: 5 } }, comments: { summary: { total_count: 0 } } }), { reactions: 5, comments: 0, shares: 0 });
    assert.deepEqual(parseIgFields({ like_count: 40, comments_count: 4, id: 'x' }), { likes: 40, comments: 4 });
    assert.equal(parseInsight({ data: [{ name: 'post_impressions_unique', values: [{ value: 321 }] }] }, 'post_impressions_unique'), 321);
    assert.equal(parseInsight({ data: [{ name: 'reach', total_value: { value: 88 } }] }, 'reach'), 88);
    assert.equal(parseInsight({ error: { message: 'x' } }, 'reach'), null);
  });

  it('etkileşim ve erişim', () => {
    assert.equal(engagement(stat({ fbReactions: 10, fbComments: 2, fbShares: 1, igLikes: 5, igComments: 1 })), 10 + 5 + 2 * 3 + 3);
    assert.equal(reach(stat({})), null);
    assert.equal(reach(stat({ fbReach: 100, igReach: 50 })), 150);
  });

  it('özet: en iyiler, şablon ve türe göre, aylar', () => {
    const s = summarize([row(1, 'cam', 10), row(2, 'cam', 30), row(3, 'bant', 5, 'milli', '2026-10'), row(4, null, 50, 'kampanya')]);
    assert.equal(s.measured, 4);
    assert.equal(s.top[0].postId, 4);
    assert.deepEqual(s.byTemplate.map((g) => [g.key, g.avg]), [['cam', 20], ['bant', 5]]);
    assert.equal(s.byCategory[0].key, 'kampanya');
    assert.deepEqual(s.byMonth.map((m) => m.month), ['2026-11', '2026-10']);
    assert.equal(summarize([]).avgEngagement, 0);
  });

  it('şablon ağırlıkları: az veriyle yok, sınırlar 0,5–2, tek ölçüm sayılmaz', () => {
    assert.deepEqual(templateWeights([row(1, 'cam', 10)]), {});
    const rows = [row(1, 'cam', 40), row(2, 'cam', 40), row(3, 'bant', 2), row(4, 'bant', 2), row(5, 'kart', 10), row(6, 'kart', 10), row(7, 'serit', 100)];
    const w = templateWeights(rows);
    assert.equal(w.cam, 1.37); // 40 / (204 / 7)
    assert.equal(w.bant, 0.5);
    assert.equal(w.serit, undefined);
  });

  it('ağırlıklı seçim başarılı şablonu daha sık seçer, ağırlık yoksa davranış değişmez', () => {
    const base = { ...DEFAULT_TEMPLATE_PREFS, variety: true };
    const seeds = Array.from({ length: 600 }, (_, i) => `gun-${i}|2026-12-${(i % 28) + 1}`);
    const count = (prefs: typeof base, id: string) => seeds.filter((s) => defaultTemplateFor(prefs, 'genel', s) === id).length;
    const plain = count(base, 'cam');
    const boosted = count({ ...base, weights: { cam: 2, gradyan: 0.5 } }, 'cam');
    assert.ok(boosted > plain * 1.5, `${boosted} > ${plain}`);
    assert.equal(defaultTemplateFor({ ...base, weights: {} }, 'genel', 'x|1'), defaultTemplateFor(base, 'genel', 'x|1'));
  });

  it('bayatlık: yeni paylaşım 6 saatte, eskisi 3 günde bir', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    assert.equal(isStale(null, '2026-12-05T10:00:00Z', now), true);
    assert.equal(isStale(stat({ fetchedAt: '2026-12-06T08:00:00Z' }), '2026-12-05T10:00:00Z', now), false);
    assert.equal(isStale(stat({ fetchedAt: '2026-12-06T05:00:00Z' }), '2026-12-05T10:00:00Z', now), true);
    assert.equal(isStale(stat({ fetchedAt: '2026-12-04T13:00:00Z' }), '2026-11-01T10:00:00Z', now), false);
  });
});
