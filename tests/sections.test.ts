/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dashboardCounts, initialSection, nextWaitingKey, parseSection, sectionOf } from '../src/lib/pool/sections';
import { callCost, priceInfo, summarizeSpend, type SpendRow } from '../src/lib/ai/spend';

describe('havuz bölümleri', () => {
  it('bölüm ayrımı', () => {
    assert.equal(sectionOf({ hasPost: true, itemCount: 3 }), 'onayli');
    assert.equal(sectionOf({ hasPost: false, itemCount: 2 }), 'secim');
    assert.equal(sectionOf({ hasPost: false, itemCount: 0 }), 'hazirlanacak');
    assert.equal(parseSection('onayli'), 'onayli');
    assert.equal(parseSection('x'), null);
    assert.equal(parseSection(undefined), null);
  });

  it('pano sayıları', () => {
    const c = dashboardCounts(
      [
        { hasPost: false, itemCount: 3 },
        { hasPost: false, itemCount: 0 },
        { hasPost: false, itemCount: 0 },
        { hasPost: true, itemCount: 3 },
      ],
      [
        { status: 'ready', scheduledAt: '2026-12-10T10:00' },
        { status: 'shared', scheduledAt: '2026-12-01T10:00' },
        { status: 'shared', scheduledAt: '2026-11-20T10:00' },
      ],
      '2026-12',
    );
    assert.deepEqual(c, { shared: 2, sharedThisMonth: 1, ready: 1, waiting: 1, todo: 2 });
    assert.equal(initialSection(c), 'secim');
    assert.equal(initialSection({ waiting: 0, ready: 2, todo: 1 }), 'onayli');
    assert.equal(initialSection({ waiting: 0, ready: 0, todo: 1 }), 'hazirlanacak');
  });

  it('sıradaki seçim bekleyen gün', () => {
    const e = (key: string, itemCount: number, hasPost = false) => ({ key, itemCount, hasPost });
    const list = [e('a', 2), e('b', 0), e('c', 3), e('d', 1, true), e('f', 2)];
    assert.equal(nextWaitingKey(list, 'a'), 'c');
    assert.equal(nextWaitingKey(list, 'f'), 'a');
    // Onaylanan gün artık listede değilse ilk bekleyen döner.
    assert.equal(nextWaitingKey(list, 'd'), 'a');
    assert.equal(nextWaitingKey([e('a', 2)], 'a'), null);
  });
});

describe('yapay zekâ harcaması', () => {
  it('maliyet ve fiyat türü', () => {
    const paid = { paid: true, pricing: { currency: 'USD' as const, perImage: 0.04, setting: '', checkedAt: '2026-12', url: '' } };
    assert.equal(callCost(paid, 'image'), 0.04);
    assert.equal(callCost(paid, 'text'), 0);
    assert.equal(callCost({ paid: false }, 'image'), 0);
    assert.equal(callCost(undefined, 'image'), 0);
    assert.equal(priceInfo({ paid: true }), 'paid');
    assert.equal(priceInfo({}), 'free');
    assert.equal(priceInfo({ custom: true }), 'unknown');
  });

  it('özet', () => {
    const rows: SpendRow[] = [
      { providerId: 'groq', modelId: 'g', month: '2026-11', kind: 'text', ok: 40, failed: 2, cost: 0 },
      { providerId: 'groq', modelId: 'g', month: '2026-12', kind: 'text', ok: 10, failed: 0, cost: 0 },
      { providerId: 'openai-image', modelId: 'o', month: '2026-12', kind: 'image', ok: 3, failed: 1, cost: 0.123 },
      { providerId: 'gemini', modelId: 'x', month: '2026-12', kind: 'image', ok: 20, failed: 0, cost: 0 },
    ];
    const m = summarizeSpend(rows, '2026-12');
    assert.deepEqual(
      m.lines.map((l) => l.providerId),
      ['openai-image', 'gemini', 'groq'],
    );
    assert.equal(m.requests, 33);
    assert.equal(m.failed, 1);
    assert.equal(m.cost, 0.123);
    const all = summarizeSpend(rows, null);
    assert.equal(all.lines.find((l) => l.providerId === 'groq')!.ok, 50);
    assert.equal(all.since, '2026-11');
    assert.equal(summarizeSpend([], null).since, null);
  });
});

import { nextReadyPost, parsePanels } from '../src/lib/dashboard';

describe('ana sayfa panosu', () => {
  it('panel durumları', () => {
    assert.deepEqual(parsePanels(null), { hafta: true, gecmis: false, durum: true, performans: true, harcama: false });
    assert.deepEqual(parsePanels('{"harcama":true,"durum":false,"x":1}'), { hafta: true, gecmis: false, durum: false, performans: true, harcama: true });
    assert.deepEqual(parsePanels('bozuk'), { hafta: true, gecmis: false, durum: true, performans: true, harcama: false });
  });
  it('sıradaki paylaşım', () => {
    const posts = [
      { status: 'shared', scheduledAt: '2026-12-01T10:00' },
      { status: 'ready', scheduledAt: '2026-12-09T10:00' },
      { status: 'ready', scheduledAt: '2026-12-07T10:00' },
    ];
    assert.deepEqual(nextReadyPost(posts, '2026-12-07T12:00'), { post: posts[2], due: true });
    assert.equal(nextReadyPost(posts, '2026-12-06T12:00')!.due, false);
    assert.equal(nextReadyPost([posts[0]], '2026-12-06T12:00'), null);
  });
});

import { weekStrip } from '../src/lib/dashboard';
import { limitState, parseLimit } from '../src/lib/ai/spend';
import { autoRefreshDue } from '../src/lib/social/stats';

describe('öneriler', () => {
  it('bu hafta şeridi', () => {
    const e = (key: string, start: string, postId: number | null, postStatus: string | null, itemCount: number) => ({ key, start, name: key, postId, postStatus, itemCount });
    const w = weekStrip([e('c', '2026-12-09', null, null, 0), e('a', '2026-12-07', 1, 'shared', 0), e('b', '2026-12-08', 2, 'ready', 0), e('d', '2026-12-13', null, null, 2), e('x', '2026-12-14', null, null, 2), e('p', '2026-12-06', null, null, 2)], '2026-12-07');
    assert.deepEqual(w.map((i) => `${i.key}:${i.state}`), ['a:shared', 'b:ready', 'c:todo', 'd:waiting']);
  });
  it('harcama sınırı', () => {
    assert.equal(parseLimit(null), null);
    assert.equal(parseLimit('0'), null);
    assert.equal(parseLimit('abc'), null);
    assert.equal(parseLimit('1.500'), 1500);
    assert.equal(parseLimit('250,5'), 250.5);
    assert.equal(limitState(1, null, 40), null);
    assert.deepEqual(limitState(5, 400, 40), { limitTry: 400, usedTry: 200, ratio: 0.5, blocked: false, reason: 'ok' });
    assert.equal(limitState(10, 400, 40)!.blocked, true);
    assert.equal(limitState(10, 400, null)!.reason, 'no-rate');
    assert.equal(limitState(0, 400, null)!.blocked, false);
  });
  it('performans kendiliğinden yenileme', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    assert.equal(autoRefreshDue(null, now), true);
    assert.equal(autoRefreshDue('2026-12-01T10:00:00Z', now), false);
    assert.equal(autoRefreshDue('2026-11-30T10:00:00Z', now), true);
  });
});
