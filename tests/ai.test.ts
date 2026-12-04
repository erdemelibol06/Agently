/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { runChain, type Candidate } from '../src/lib/ai/chain';
import {
  availability,
  dateInZone,
  nextReset,
  normalizeUsage,
  pacificOffsetMinutes,
  recordQuotaError,
  recordSuccess,
} from '../src/lib/ai/quota';
import { AiError, classifyHttpStatus, type ModelConfig, type ProviderConfig } from '../src/lib/ai/types';

const groqModel: ModelConfig = { id: 'm', kind: 'text', dailyLimit: 3, reset: 'utc' };
const pacificModel: ModelConfig = { id: 'g', kind: 'text', dailyLimit: 2, reset: 'pacific' };
const hourly: ModelConfig = { id: 'p', kind: 'image', dailyLimit: null, hourlyLimit: 2, reset: 'utc' };

describe('saat dilimi ve sıfırlama', () => {
  it('Pasifik saatinde yaz/kış farkı', () => {
    assert.equal(pacificOffsetMinutes(new Date('2026-07-01T12:00:00Z')), -420);
    assert.equal(pacificOffsetMinutes(new Date('2026-12-04T12:00:00Z')), -480);
  });

  it('Pasifik gece yarısından önce gün değişmez', () => {
    // 4 Aralık 07:59 UTC = 3 Aralık 23:59 PST
    assert.equal(dateInZone('pacific', new Date('2026-12-04T07:59:00Z')), '2026-12-03');
    assert.equal(dateInZone('pacific', new Date('2026-12-04T08:00:00Z')), '2026-12-04');
  });

  it('sonraki sıfırlama', () => {
    assert.equal(nextReset('utc', new Date('2026-12-04T20:00:00Z')).toISOString(), '2026-12-05T00:00:00.000Z');
    assert.equal(nextReset('pacific', new Date('2026-12-04T20:00:00Z')).toISOString(), '2026-12-05T08:00:00.000Z');
  });
});

describe('kota sayacı', () => {
  const now = new Date('2026-12-04T10:00:00Z');

  it('başarılı istekleri sayar ve sınırda durur', () => {
    let u = null as ReturnType<typeof recordSuccess> | null;
    for (let i = 0; i < 3; i++) {
      assert.equal(availability(groqModel, u, now).status, 'ok');
      u = recordSuccess(groqModel, u, now);
    }
    const a = availability(groqModel, u, now);
    assert.equal(a.status, 'exhausted');
  });

  it('ertesi gün sayaç sıfırlanır', () => {
    const u = { period: '2026-12-03', count: 3, hour: '2026-12-03T23', hourCount: 3, blockedUntil: null };
    assert.equal(normalizeUsage(groqModel, u, now).count, 0);
    assert.equal(availability(groqModel, u, now).status, 'ok');
  });

  it('kalan hakkı hesaplar', () => {
    const u = recordSuccess(pacificModel, null, now);
    const a = availability(pacificModel, u, now);
    assert.equal(a.status, 'ok');
    assert.equal(a.remaining, 1);
  });

  it('sınırı bilinmeyen modelde kalan null', () => {
    const a = availability({ ...groqModel, dailyLimit: null }, null, now);
    assert.equal(a.status, 'ok');
    assert.equal(a.remaining, null);
  });

  it('saatlik sınır', () => {
    let u = recordSuccess(hourly, null, now);
    u = recordSuccess(hourly, u, now);
    assert.equal(availability(hourly, u, now).status, 'exhausted');
    assert.equal(availability(hourly, u, new Date('2026-12-04T11:00:00Z')).status, 'ok');
  });

  it('kota hatası: kısa bekleme süresi', () => {
    const u = recordQuotaError(groqModel, null, now, 60);
    assert.equal(availability(groqModel, u, now).status, 'blocked');
    assert.equal(availability(groqModel, u, new Date('2026-12-04T10:01:01Z')).status, 'ok');
  });

  it('kota hatası: süre yoksa gün sonuna kadar', () => {
    const u = recordQuotaError(groqModel, null, now);
    assert.equal(u.blockedUntil, '2026-12-05T00:00:00.000Z');
  });
});

describe('HTTP hata sınıflandırması', () => {
  it('durum kodları', () => {
    assert.equal(classifyHttpStatus(429), 'quota');
    assert.equal(classifyHttpStatus(401), 'auth');
    assert.equal(classifyHttpStatus(403, 'Quota exceeded'), 'quota');
    assert.equal(classifyHttpStatus(503), 'server');
    assert.equal(classifyHttpStatus(400, 'limit: 0'), 'quota');
    assert.equal(classifyHttpStatus(400, 'bad prompt'), 'bad-request');
  });
});

describe('sıralı geçiş', () => {
  const c = (id: string): Candidate => ({ providerId: id, providerName: id, modelId: 'x' });

  it('anahtarı olmayanı ve kotası dolanı atlar', async () => {
    const r = await runChain([c('a'), c('b'), c('c')], {
      isConfigured: (x) => x.providerId !== 'a',
      isAvailable: (x) => x.providerId !== 'b',
      call: async (x) => `sonuç-${x.providerId}`,
    });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value, 'sonuç-c');
      assert.deepEqual(
        r.attempts.map((a) => [a.candidate.providerId, a.outcome, a.reason]),
        [
          ['a', 'skipped', 'not-configured'],
          ['b', 'skipped', 'quota'],
          ['c', 'success', undefined],
        ],
      );
    }
  });

  it('kota hatası veren sağlayıcıdan sonrakine geçer ve bildirir', async () => {
    const errors: string[] = [];
    const r = await runChain([c('a'), c('b')], {
      isConfigured: () => true,
      isAvailable: () => true,
      call: async (x) => {
        if (x.providerId === 'a') throw new AiError('quota', 'doldu', { status: 429 });
        return 'ok';
      },
      onError: (x, e) => {
        errors.push(`${x.providerId}:${e.type}`);
      },
    });
    assert.equal(r.ok, true);
    assert.deepEqual(errors, ['a:quota']);
  });

  it('hepsi doluysa all-exhausted', async () => {
    const r = await runChain([c('a'), c('b')], {
      isConfigured: () => true,
      isAvailable: () => false,
      call: async () => 'x',
    });
    assert.deepEqual(r.ok ? null : r.reason, 'all-exhausted');
  });

  it('hiç anahtar yoksa no-provider', async () => {
    const r = await runChain([c('a')], { isConfigured: () => false, isAvailable: () => true, call: async () => 'x' });
    assert.deepEqual(r.ok ? null : r.reason, 'no-provider');
  });

  it('ağ hatası all-failed olur', async () => {
    const r = await runChain([c('a')], {
      isConfigured: () => true,
      isAvailable: () => true,
      call: async () => {
        throw new TypeError('Network request failed');
      },
    });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.reason, 'all-failed');
      assert.equal(r.attempts[0].reason, 'network');
    }
  });
});

describe('aiModels.json', () => {
  const cfg = JSON.parse(readFileSync(new URL('../src/config/aiModels.json', import.meta.url), 'utf8')) as {
    providers: ProviderConfig[];
    defaultOrder: { text: string[]; image: string[] };
  };

  it('kimlikler benzersiz, ücretli sağlayıcı ve Unsplash yok', () => {
    const ids = cfg.providers.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.includes('unsplash'), false);
    assert.equal(ids.includes('openai'), false);
  });

  it('her sağlayıcının en az bir modeli, anahtar alanı ve rehberi var', () => {
    for (const p of cfg.providers) {
      assert.ok(p.models.length > 0, p.id);
      assert.ok(p.keyFields.length > 0, p.id);
      assert.ok(p.guide.length > 0, p.id);
      assert.match(p.signupUrl, /^https:\/\//);
    }
  });

  it('görsel sırası: Cloudflare, Gemini, Pollinations, Pexels, Pixabay', () => {
    assert.deepEqual(cfg.defaultOrder.image, ['cloudflare', 'gemini', 'pollinations', 'pexels', 'pixabay']);
    assert.deepEqual(cfg.defaultOrder.text, ['groq', 'gemini', 'openrouter', 'mistral']);
  });

  it('sıralardaki her sağlayıcı o türde model sunuyor', () => {
    for (const kind of ['text', 'image'] as const) {
      for (const id of cfg.defaultOrder[kind]) {
        const p = cfg.providers.find((x) => x.id === id);
        assert.ok(p, id);
        assert.ok(p!.models.some((m) => m.kind === kind), `${id} ${kind}`);
      }
    }
  });
});

import { buildPostTextRequest, fallbackBrief, findBannedPhrases, parseImageBrief } from '../src/lib/ai/prompts';

describe('mevzuat kontrolü ve komutlar', () => {
  it('yasaklı ifadeleri bulur (Türkçe büyük/küçük harf)', () => {
    assert.deepEqual(findBannedPhrases('EN UCUZ kasko burada!'), ['en ucuz']);
    assert.deepEqual(findBannedPhrases('Hasarınız garantili ödenir.'), ['garanti']);
    assert.deepEqual(findBannedPhrases('%100 kesin ödeme'), ['kesin ödeme', '%100']);
    assert.deepEqual(findBannedPhrases('Poliçenizi gözden geçirmeyi unutmayın.'), []);
  });

  it('anma günlerinde satış yasağı komuta eklenir', () => {
    const r = buildPostTextRequest({ name: 'Atatürk\'ü Anma Günü', dateText: '10 Kasım', solemn: true });
    assert.match(r.user, /anma günüdür/);
    assert.match(r.system, /en ucuz/);
  });

  it('görsel tarifi JSON ayrıştırma', () => {
    assert.deepEqual(parseImageBrief('```json\n{"imagePrompt":"A calm sea","stockQuery":"sea calm"}\n```'), {
      imagePrompt: 'A calm sea',
      stockQuery: 'sea calm',
    });
    assert.equal(parseImageBrief('bozuk yanıt'), null);
    assert.equal(parseImageBrief('{"imagePrompt":""}'), null);
  });

  it('yedek tarif', () => {
    assert.match(fallbackBrief({ name: 'Yılbaşı', dateText: '1 Ocak' }).imagePrompt, /Yılbaşı/);
  });
});
