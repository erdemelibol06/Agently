/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { briefFromVisual, findBannedPhrases } from '../src/lib/ai/prompts';
import {
  buildProductTextRequest,
  checkProductText,
  fallbackProductText,
  parseProductDayId,
  productAlerts,
  productDayId,
  productOccurrence,
  seriesOrder,
  topicsOf,
  stripSource,
  cleanProduct,
  matchFor,
  mergeProducts,
  newProductId,
  productProblems,
  visualFor,
  COVERAGE_SAFETY,
  type ProductConfig,
} from '../src/lib/products';

const CFG: ProductConfig = JSON.parse(readFileSync(new URL('../src/config/sigortaUrunleri.json', import.meta.url), 'utf8'));
const byId = (id: string) => CFG.products.find((p) => p.id === id)!;

describe('sigorta ürünleri', () => {
  it('bilgi tabanı tutarlı: yasaklı ifade ve rakam yok, her üründe tanım ve kaynak var', () => {
    const ids = new Set<string>();
    for (const p of CFG.products) {
      assert.ok(!ids.has(p.id), p.id);
      ids.add(p.id);
      assert.ok(p.source.length > 5, p.id);
      assert.ok(topicsOf(p).includes('nedir'), p.id);
      assert.ok(CFG.groups[p.group], p.id);
      for (const f of p.facts) {
        assert.deepEqual(findBannedPhrases(f.text), [], `${p.id}: ${f.text}`);
        assert.doesNotMatch(f.text, /\d/, `${p.id} bilgilerinde yıllık değişen rakam olmamalı: ${f.text}`);
      }
      assert.deepEqual(findBannedPhrases(p.tagline), [], p.id);
    }
    for (const id of ['trafik', 'kasko', 'dask', 'konut', 'tss', 'seyahat', 'ferdi-kaza', 'hayat', 'bes', 'isyeri']) assert.ok(ids.has(id), id);
  });

  it('gün kimliği ve içerik', () => {
    assert.deepEqual(parseProductDayId(productDayId('ferdi-kaza', 'kapsam')), { productId: 'ferdi-kaza', topic: 'kapsam' });
    assert.equal(parseProductDayId('sozluk-muafiyet'), null);
    const o = productOccurrence(CFG, byId('kasko'), 'hasar', '2026-12-10');
    assert.equal(o.headline, 'Hasar anında ne yapmalı?');
    assert.equal(o.category, 'urun');
    const all = [o.visual!.scene, ...(o.visual!.scenes ?? []).map((x) => x.scene)].join(' | ');
    assert.match(all, /dented/);
    assert.match(all, /flames|flooded|windshield/);
    assert.equal(productOccurrence(CFG, byId('dask'), 'nedir', '2026-12-10').headline, 'Zorunlu deprem sigortası nedir?');
  });

  it('teminat sahneleri: kapsam konusunda sırayla, her hafta kaldığı yerden', () => {
    const kasko = byId('kasko');
    const cov = kasko.visual.coverages ?? [];
    assert.ok(cov.length >= 8);
    const names = cov.map((c) => c.name).join(' ');
    for (const w of ['Yanma', 'Sel', 'Cam kırılması', 'Yolda kalma', 'Çalınma', 'Devrilme']) assert.ok(names.includes(w), w);
    const week = (date: string) => {
      const v = productOccurrence(CFG, kasko, 'kapsam', date).visual!;
      return { v, list: [v.scene, ...(v.scenes ?? []).map((x) => x.scene)] };
    };
    const a = week('2026-12-10');
    const b = week('2026-12-17');
    assert.equal(a.v.ordered, true);
    assert.equal(a.list.length, cov.length);
    // Kapsam konusunda yalnızca teminat sahneleri; hepsinde yaralı olmadığı notu.
    assert.ok(a.list.every((s) => s.includes(COVERAGE_SAFETY)));
    // Bir sonraki hafta üç alternatif sonrasından devam eder.
    assert.equal(b.list[0], a.list[3]);
    // İMM'de lüks araç ve zincirleme kaza; trafikte üçüncü kişiye çarpma.
    const imm = (byId('imm').visual.coverages ?? []).map((c) => c.scene).join(' ');
    assert.match(imm, /luxury/);
    assert.match(imm, /pileup/);
    assert.match((byId('trafik').visual.coverages ?? []).map((c) => c.scene).join(' '), /rear-end/);
    // Teminatı olan her ürünün sahneleri İngilizce ve dolu.
    for (const p of CFG.products) for (const c of p.visual.coverages ?? []) assert.ok(c.scene.length > 40 && c.stock && c.name, `${p.id} ${c.name}`);
  });

  it('hasar sahnelerinde iyimser değil gerçekçi ton (yalnızca ürünlerde)', () => {
    const o = productOccurrence(CFG, byId('kasko'), 'kapsam', '2026-12-10');
    const b = briefFromVisual({ name: o.name, dateText: '10 Aralık 2026', category: 'urun', visual: o.visual }, 0)!;
    assert.match(b.imagePrompt, /serious yet calm/);
    assert.doesNotMatch(b.imagePrompt, /optimistic/);
    const g = briefFromVisual({ name: 'İtfaiye Haftası', dateText: '25 Eylül', category: 'sigorta', visual: { scene: 'firefighters beside a fire truck', stock: 'firefighters' } }, 0)!;
    assert.match(g.imagePrompt, /optimistic/);
  });

  it('diğer konularda ana sahne + teminat sahneleri; genel yaşam sahneleri yok', () => {
    const p = byId('kasko');
    const v = visualFor(p, 'nedir');
    const list = [v.scene, ...(v.scenes ?? []).map((x) => x.scene)];
    assert.equal(list[0], p.visual.scene);
    assert.ok(list.slice(1).every((s) => s.includes(COVERAGE_SAFETY)));
    assert.equal(list.length, 1 + (p.visual.coverages ?? []).length);
    assert.equal(v.ordered, undefined);
  });

  it('teminat sahnesi olmayan üründe (hayat) genel sahneler kullanılır', () => {
    const v = visualFor(byId('hayat'), 'nedir');
    assert.ok((v.scenes ?? []).length > 5);
  });

  it('seri sırası önce tüm ürünlerin tanımı', () => {
    const order = seriesOrder(CFG.products);
    assert.equal(order[0], 'urun-trafik.nedir');
    assert.equal(order[1], 'urun-kasko.nedir');
    assert.equal(new Set(order).size, order.length);
  });

  it('metin isteği yalnızca kaynak bilgilerini içerir', () => {
    const r = buildProductTextRequest(CFG, byId('dask'), 'kapsam', 'Örnek Sigorta');
    assert.match(r.user, /Zorunlu Deprem Sigortası Genel Şartları/);
    assert.match(r.user, /eşyalarını karşılamaz/);
    assert.match(r.system, /EKLEME/);
    const fb = fallbackProductText(CFG, byId('dask'), 'kapsam', 'Örnek Sigorta');
    assert.doesNotMatch(fb, /Kaynak:/);
    assert.equal(stripSource('Metin.\n\nKaynak: Kasko Genel Şartları.\nBize ulaşın.'), 'Metin.\n\nBize ulaşın.');
    assert.deepEqual(checkProductText(fb, byId('dask')), []);
  });

  it('kaynak kontrolü: uydurma rakam ve kesin vaat yakalanır', () => {
    const p = byId('kasko');
    const issues = checkProductText('Kasko ile 5 gün içinde %100 ödeme! Her türlü hasar karşılanır. Kaynak: 2024 tarihli şartlar', p);
    assert.deepEqual(issues.map((i) => i.kind), ['number', 'number', 'absolute']);
    assert.deepEqual(checkProductText('Kasko aracınızı poliçe şartlarına göre güvenceye alır.', p), []);
  });

  it('mevzuat uyarısı: ilk taramadakiler ve kontrol edilenler sayılmaz', () => {
    const items = [
      { url: 'https://tsb.org.tr/a.pdf', title: 'Kasko Sigortası Genel Şartları', firstSeen: '2026-12-01T10:00:00Z' },
      { url: 'https://tsb.org.tr/b.pdf', title: 'Kasko Sigortası Genel Şartlarında Değişiklik', firstSeen: '2026-12-20T10:00:00Z' },
      { url: 'https://seddk.gov.tr/c', title: 'Sağlık sigortası genelgesi', firstSeen: '2026-12-21T10:00:00Z' },
    ];
    assert.deepEqual(productAlerts(byId('kasko'), items, null).map((i) => i.url), ['https://tsb.org.tr/b.pdf']);
    assert.deepEqual(productAlerts(byId('kasko'), items, '2026-12-22T00:00:00Z'), []);
    assert.equal(productAlerts(byId('tss'), items, null).length, 1);
  });

  it('ürün yönetimi: düzenlenen, eklenen ve kapatılan ürünler birleşir', () => {
    const kasko = byId('kasko');
    const edited = { ...kasko, tagline: 'Yeni alt yazı' };
    const custom = cleanProduct({ ...byId('sorumluluk'), id: newProductId('Diş Hekimi Sorumluluk', 1_700_000_000_000), name: ' Diş Hekimi Sorumluluk ', match: '' });
    const list = mergeProducts(CFG.products, [edited, custom], new Set(['koltuk']));
    assert.equal(list.length, CFG.products.length + 1);
    assert.equal(list.find((e) => e.product.id === 'kasko')!.origin, 'edited');
    assert.equal(list.find((e) => e.product.id === 'kasko')!.product.tagline, 'Yeni alt yazı');
    const c = list.find((e) => e.origin === 'custom')!;
    assert.match(c.product.id, /^ozel-dis-hekimi-sorumluluk-[a-z0-9]{4}$/);
    assert.ok(!c.product.id.includes('.'));
    assert.equal(c.product.name, 'Diş Hekimi Sorumluluk');
    assert.ok(list.find((e) => e.product.id === 'koltuk')!.hidden);
    assert.equal(parseProductDayId(productDayId(c.product.id, 'kapsam'))!.productId, c.product.id);
  });

  it('ürün yönetimi: eksik bilgi ve eşleşme kelimesi', () => {
    assert.equal(matchFor('Diş hekimi sorumluluk sigortası'), 'diş hekimi sorumluluk');
    const empty = { ...byId('kasko'), name: '', facts: [] };
    assert.equal(productProblems(empty).length, 2);
    assert.deepEqual(productProblems(byId('kasko')), []);
    const cleaned = cleanProduct({ ...byId('kasko'), facts: [{ topic: 'nedir', text: '  ' }, { topic: 'kapsam', text: ' A ' }], tags: ['#Kasko Sigortası'] });
    assert.deepEqual(cleaned.facts, [{ topic: 'kapsam', text: 'A' }]);
    assert.deepEqual(cleaned.tags, ['KaskoSigortası']);
  });

  it('kendi ürününde teminat sahneleri: boşlar atılır, stok kelimeleri sahneden, eksikler uyarılır', () => {
    const base = byId('sorumluluk');
    const draft = {
      ...base,
      visual: {
        ...base.visual,
        coverages: [
          { name: ' Su baskını ', scene: ' a dental clinic flooded by a burst pipe, water around the chair ', stock: '' },
          { name: '', scene: '', stock: '' },
          { name: 'Yangın', scene: 'a dental clinic after a small electrical fire', stock: 'clinic fire' },
        ],
      },
    };
    const c = cleanProduct(draft);
    assert.deepEqual(c.visual.coverages, [
      { name: 'Su baskını', scene: 'a dental clinic flooded by a burst pipe, water around the chair', stock: 'a dental clinic flooded' },
      { name: 'Yangın', scene: 'a dental clinic after a small electrical fire', stock: 'clinic fire' },
    ]);
    // İki sahne varsa "Neleri kapsar?" bunlarla hazırlanır.
    const v = visualFor(c, 'kapsam', '2026-12-10');
    assert.equal([v.scene, ...(v.scenes ?? []).map((x) => x.scene)].every((x) => x.includes('dental clinic') && x.includes(COVERAGE_SAFETY)), true);
    assert.equal(productProblems({ ...draft, visual: { ...draft.visual, coverages: [{ name: 'Hırsızlık', scene: ' ', stock: '' }] } }).length, 1);
    assert.equal(productProblems({ ...draft, visual: { ...draft.visual, coverages: [{ name: '', scene: 'a broken window', stock: '' }] } }).length, 1);
  });
});

import { buildPostTextRequest as _bptr } from '../src/lib/ai/prompts';
import { buildProductTextRequest as _bprod, withAddedScenes, type Product } from '../src/lib/products';
import { parseTone, toneInstruction } from '../src/lib/ai/tone';

describe('metin tonu', () => {
  it('ayar okunur, bilinmeyen değer dengeliye döner', () => {
    assert.equal(parseTone('samimi'), 'samimi');
    assert.equal(parseTone('xyz'), 'dengeli');
    assert.equal(parseTone(null), 'dengeli');
  });

  it('istemlere yansır; kısa tonda uzunluk değişir', () => {
    const base = { name: 'Yılbaşı', dateText: '1 Ocak', category: 'genel' };
    assert.match(_bptr({ ...base, textTone: 'resmi' }).user, /resmî ve kurumsal/);
    assert.match(_bptr({ ...base, textTone: 'kisa' }).user, /1-2 kısa cümlelik/);
    assert.match(_bptr(base).user, /2-4 cümlelik/);
    assert.doesNotMatch(_bptr(base).user, /Üslup:/);
    assert.match(_bprod(CFG, byId('kasko'), 'kapsam', 'Acente', undefined, 'samimi').user, /samimi/);
  });

  it('anma ve dini günlerde samimi ton emoji önermez', () => {
    assert.match(toneInstruction('samimi', { solemn: true }), /emoji kullanma/);
    assert.match(toneInstruction('samimi', { religious: true }), /ağırbaşlılığını koru/);
    assert.match(toneInstruction('samimi'), /tek bir emoji/);
  });
});

describe('düzenlenmiş ürüne yeni sahneler', () => {
  it('yalnızca yeni sürüm sahneleri eklenir; silinenler geri gelmez, teminat kendi adının sonuna', () => {
    const base = { id: 'x', name: 'X', short: 'X', group: 'diger', mandatory: false, source: '', match: '', tagline: '', tags: [], facts: [] };
    const builtin: any = {
      ...base,
      visual: {
        scene: 'a',
        stock: 'a',
        scenes: [{ scene: 'eski', stock: 's' }, { scene: 'yeni1', stock: 's', v: 2 }],
        coverages: [
          { name: 'T1', scene: 't1', stock: 's' },
          { name: 'T2', scene: 't2', stock: 's' },
          { name: 'T1', scene: 't1b', stock: 's', v: 2 },
        ],
      },
    };
    const user: any = { ...base, visual: { scene: 'benim', stock: 'a', scenes: [], coverages: [{ name: 'T1', scene: 't1', stock: 's' }, { name: 'T2', scene: 't2', stock: 's' }] } };
    const out = withAddedScenes(user, builtin, 2);
    assert.deepEqual(out.visual.scenes!.map((s) => s.scene), ['yeni1']);
    assert.deepEqual(out.visual.coverages!.map((c) => c.scene), ['t1', 't1b', 't2']);
    assert.equal((out.visual.scenes![0] as any).v, undefined);
    assert.equal(withAddedScenes(out, builtin, 2), out);
  });
});

describe('ürün görsel sahneleri', () => {
  it('her hazır ürünün en az 30 sahnesi var', () => {
    const cfg = JSON.parse(readFileSync('src/config/sigortaUrunleri.json', 'utf8')) as { products: Product[] };
    for (const p of cfg.products) {
      const v = p.visual;
      const list = [v.scene, ...(v.hasarScene ? [v.hasarScene] : []), ...(v.scenes ?? []).map((s) => s.scene), ...(v.hasarScenes ?? []).map((s) => s.scene), ...(v.coverages ?? []).map((c) => c.scene)];
      assert.ok(list.length >= 30, `${p.id}: ${list.length}`);
    }
  });
});
