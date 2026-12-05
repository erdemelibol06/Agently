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

  it('kimlikler benzersiz, Unsplash yok', () => {
    const ids = cfg.providers.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.includes('unsplash'), false);
  });

  it('ücretli sağlayıcılar varsayılan kapalı, yalnızca görsel, günlük 20 ile sınırlı, ücretsizlerden sonra', () => {
    const paid = cfg.providers.filter((p) => p.paid);
    assert.ok(paid.length >= 6);
    const order = cfg.defaultOrder.image;
    for (const p of paid) {
      assert.equal(p.defaultEnabled, false, p.id);
      assert.equal(p.category, 'image', p.id);
      for (const m of p.models) assert.equal(m.dailyLimit, 20, p.id);
      assert.ok(order.indexOf(p.id) > order.indexOf('gemini'), p.id);
      assert.ok(order.indexOf(p.id) < order.indexOf('pexels'), p.id);
      assert.ok(p.guide.some((g) => /Ücretli/.test(g)), p.id);
    }
    // Ücretsiz sağlayıcılardan hiçbiri ücretli işaretli değil.
    for (const id of ['groq', 'gemini', 'cloudflare', 'cloudflare-lucid', 'pexels']) assert.equal(cfg.providers.find((p) => p.id === id)?.paid, undefined);
  });

  it('her sağlayıcının en az bir modeli, anahtar alanı ve rehberi var', () => {
    for (const p of cfg.providers) {
      assert.ok(p.models.length > 0, p.id);
      assert.ok(p.keyFields.length > 0, p.id);
      assert.ok(p.guide.length > 0, p.id);
      if (!p.custom) assert.match(p.signupUrl, /^https:\/\//);
    }
  });

  it('görsel sırası: önce ücretsiz yapay zekâ, sonra ücretli (kapalı), en sonda stok', () => {
    const free = cfg.defaultOrder.image.filter((id) => !cfg.providers.find((p) => p.id === id)?.paid);
    assert.deepEqual(free, ['cloudflare-lucid', 'cloudflare-flux2', 'cloudflare', 'gemini', 'zhipu-cogview', 'pollinations', 'pexels', 'pixabay']);
    assert.deepEqual(cfg.defaultOrder.text, ['groq', 'gemini', 'openrouter', 'mistral', 'custom']);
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
    const b = parseImageBrief('```json\n{"scene":"A calm sea","stockQuery":"sea calm"}\n```');
    assert.ok(b);
    assert.match(b!.imagePrompt, /^A calm sea\. /);
    assert.equal(b!.stockQuery, 'sea calm');
    assert.equal(parseImageBrief('bozuk yanıt'), null);
    assert.equal(parseImageBrief('{"scene":""}'), null);
  });

  it('yedek tarif Türkçe gün adını görsel komutuna koymaz', () => {
    const b = fallbackBrief({ name: 'Acentemizin 10. yılı', dateText: '1 Ocak' });
    assert.doesNotMatch(b.imagePrompt, /Acentemizin/);
  });
});

import { pickStockResult } from '../src/lib/ai/adapters';
import { briefFromVisual, briefViolations, prefersRealPhoto, stockAvoidTerms, type DayContext } from '../src/lib/ai/prompts';
import type { DayDefinition } from '../src/lib/calendar/engine';

const BUILTIN_DAYS_FOR_TEST: DayDefinition[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;

const ctxOf = (id: string): DayContext => {
  const d = BUILTIN_DAYS_FOR_TEST.find((x) => x.id === id)!;
  return { name: d.name, dateText: '', category: d.category, solemn: d.tone === 'solemn', visual: d.visual };
};

describe('görsel ve konu uyumu', () => {
  it('her günün elle yazılmış sahnesi ve stok kelimeleri var', () => {
    for (const d of BUILTIN_DAYS_FOR_TEST) {
      assert.ok(d.visual?.scene && d.visual.scene.length > 20, `${d.id} sahne`);
      assert.ok(d.visual?.stock && d.visual.stock.split(' ').length >= 2, `${d.id} stok`);
    }
  });

  it('tariflerde ülke/şehir adı geçmez, dini olmayan günlerde dini öğe yok', () => {
    for (const d of BUILTIN_DAYS_FOR_TEST) {
      const ctx = ctxOf(d.id);
      for (const v of [0, 1, 2]) {
        const b = briefFromVisual(ctx, v)!;
        const allowed = (d.visual?.places ?? []).map((w) => w.toLowerCase());
        const banned = ['turkey', 'turkish', 'istanbul', 'ankara'].filter((w) => !allowed.includes(w));
        assert.doesNotMatch(`${b.imagePrompt} ${b.stockQuery}`, new RegExp(banned.join('|'), 'i'), d.id);
        assert.deepEqual(briefViolations(b, ctx), [], d.id);
      }
    }
  });

  it('Dünya Kadın Hakları Günü: kadın ve oy sandığı, cami değil', () => {
    const ctx = ctxOf('kadin-haklari-gunu');
    const b = briefFromVisual(ctx)!;
    assert.match(b.imagePrompt, /woman/);
    assert.match(b.imagePrompt, /ballot|voting/);
    assert.ok(stockAvoidTerms(ctx).includes('mosque'));
    assert.deepEqual(briefViolations({ imagePrompt: 'A mosque at sunset', stockQuery: 'mosque' }, ctx), ['religious']);
    assert.equal(parseImageBrief('{"scene":"Blue mosque with women","stockQuery":"mosque women"}', ctx), null);
  });

  it('dini günlerde dini öğeye izin var, milli günlerde bayrağa izin var', () => {
    assert.deepEqual(briefViolations({ imagePrompt: 'a mosque lantern', stockQuery: 'ramadan lantern' }, ctxOf('ramazan-baslangici')), []);
    assert.ok(!stockAvoidTerms(ctxOf('29-ekim')).includes('flag'));
    assert.ok(stockAvoidTerms(ctxOf('ogretmenler-gunu')).includes('flag'));
  });

  it('Atatürk günlerinde gerçek fotoğraf ve yer adı korunur', () => {
    const ctx = ctxOf('ataturk-ankarada');
    assert.ok(prefersRealPhoto(ctx));
    assert.equal(ctx.visual?.album, 'ataturk');
    assert.equal(briefFromVisual(ctx, 0)!.stockQuery, 'Ataturk');
    assert.match(briefFromVisual(ctx, 0)!.imagePrompt, /citadel|Ankara/);
    assert.match(briefFromVisual(ctxOf('ankara-baskent'), 0)!.imagePrompt, /Ankara/);
    assert.ok(!stockAvoidTerms(ctxOf('istanbulun-fethi')).includes('istanbul'));
    assert.ok(stockAvoidTerms(ctxOf('ogretmenler-gunu')).includes('istanbul'));
    for (const id of ['10-kasim', '29-ekim', '19-mayis', '30-agustos', '23-nisan']) assert.equal(ctxOf(id).visual?.album, 'ataturk', id);
  });

  it('stok sonuçlarından konuya aykırı olanlar elenir', () => {
    const items = [
      { alt: 'Blue Mosque in Istanbul at night' },
      { alt: 'Woman putting ballot in box' },
      { alt: 'Minaret and sky' },
    ];
    const avoid = stockAvoidTerms(ctxOf('kadin-haklari-gunu'));
    for (let i = 0; i < 10; i++) {
      assert.equal(pickStockResult(items, (x) => x.alt, avoid)?.alt, 'Woman putting ballot in box');
    }
    assert.equal(pickStockResult([{ alt: 'mosque' }], (x) => x.alt, avoid), null);
  });
});

import { mergeOrder } from '../src/lib/ai/chain';
import { visualFor } from '../src/lib/products';

describe('görsel çeşitliliği ve yeni sağlayıcılar', () => {
  it('yeni sağlayıcılar kayıtlı sırada varsayılan yerine girer', () => {
    const defaults = ['cloudflare-lucid', 'cloudflare-flux2', 'cloudflare', 'gemini', 'pollinations', 'pexels', 'pixabay'];
    assert.deepEqual(mergeOrder(['gemini', 'cloudflare', 'pollinations', 'pexels', 'pixabay'], defaults), [
      'gemini',
      'cloudflare-lucid',
      'cloudflare-flux2',
      'cloudflare',
      'pollinations',
      'pexels',
      'pixabay',
    ]);
    assert.deepEqual(mergeOrder(undefined, defaults), defaults);
  });

  it('ürün görsellerinde üç alternatif üç farklı hikâye anlatır', () => {
    const cfg = JSON.parse(readFileSync(new URL('../src/config/sigortaUrunleri.json', import.meta.url), 'utf8'));
    const trafik = cfg.products.find((p: any) => p.id === 'trafik');
    const visual = visualFor(trafik, 'nedir');
    const day: DayContext = { name: 'Trafik sigortası nedir?', dateText: '7 Aralık 2026', category: 'urun', visual };
    const briefs = [0, 1, 2].map((v) => briefFromVisual(day, v)!);
    assert.equal(new Set(briefs.map((b) => b.stockQuery)).size, 3);
    assert.ok(briefs.some((b) => /accident|broken down|crash|tow/i.test(b.imagePrompt)));
    assert.ok(briefs.every((b) => !/3D render/i.test(b.imagePrompt)), 'ürünlerde yalnızca fotoğraf stili');
    const hasar = visualFor(trafik, 'hasar');
    assert.ok(/report|photograph|tow/i.test(hasar.scene));
    for (const p of cfg.products) assert.ok((p.visual.scenes ?? []).length >= 1, p.id);
  });
});

describe('kota engeli', () => {
  it('başarılı istek önceki "kota doldu" engelini kaldırır (ör. faturalandırma açıldıktan sonra)', () => {
    const m = { id: 'x', kind: 'image' as const, dailyLimit: null, reset: 'pacific' as const };
    const now = new Date('2026-12-05T12:00:00Z');
    const blocked = recordQuotaError(m, null, now);
    assert.equal(availability(m, blocked, now).status, 'blocked');
    const ok = recordSuccess(m, blocked, now);
    assert.equal(availability(m, ok, now).status, 'ok');
  });
});
