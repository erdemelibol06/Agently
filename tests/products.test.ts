/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { findBannedPhrases } from '../src/lib/ai/prompts';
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
    assert.match(o.visual!.scene, /dented/);
    assert.equal(productOccurrence(CFG, byId('dask'), 'nedir', '2026-12-10').headline, 'Zorunlu deprem sigortası nedir?');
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
});
