import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  adFiles,
  adImagePrompt,
  adProblems,
  buildAdCaptionRequest,
  builtinEnglish,
  cardFromProduct,
  defaultAd,
  fallbackAdCaption,
  parseAd,
  parseSceneTranslation,
  sceneKey,
  stockQueryOf,
} from '../src/lib/ads/ads';
import { BACKGROUND_PRESETS, PRODUCT_AD_COPY, PRODUCT_AD_SCENES } from '../src/lib/ads/scenes';
import { findBannedPhrases } from '../src/lib/ai/prompts';
import config from '../src/config/sigortaUrunleri.json';

const infos = (config.products as { id: string; short: string; group: string; tagline: string }[]).map((p) => ({ id: p.id, short: p.short, group: p.group, tagline: p.tagline }));

describe('reklamlar', () => {
  it('varsayılan reklam örnekteki gibi üç kart ve dört öne çıkan içerir, yasaklı ifade yok', () => {
    const d = defaultAd(infos);
    assert.deepEqual(d.cards.map((c) => c.productId), ['trafik', 'kasko', 'tss']);
    assert.equal(d.features.length, 4);
    assert.deepEqual(adProblems(d), []);
  });

  it('her ürünün kart metni ve istemi var; hazır metinlerde yasaklı ifade yok', () => {
    for (const p of infos) {
      assert.ok(PRODUCT_AD_SCENES[p.id], `${p.id} sahnesi yok`);
      assert.ok(PRODUCT_AD_COPY[p.id], `${p.id} metni yok`);
      assert.deepEqual(findBannedPhrases(PRODUCT_AD_COPY[p.id]), [], p.id);
    }
  });

  it('yasaklı ifade ve eksikler yakalanır', () => {
    const d = defaultAd(infos);
    d.ctaText = 'En ucuz kasko garantisi!';
    d.headline = '';
    const probs = adProblems(d).join(' ');
    assert.match(probs, /en ucuz/);
    assert.match(probs, /garanti/);
    assert.match(probs, /Ana başlığı/);
  });

  it('kayıt ve okuma; bozuk veri güvenle okunur', () => {
    const d = defaultAd(infos);
    d.cards[0].image = 'ai-x.jpg';
    d.backgroundImage = 'bg.jpg';
    const back = parseAd(JSON.stringify(d))!;
    assert.deepEqual(back, d);
    assert.deepEqual(adFiles(back), ['bg.jpg', 'ai-x.jpg']);
    assert.equal(parseAd('{bozuk'), null);
    assert.equal(parseAd(JSON.stringify({ cards: [{ icon: 'yok' }] }))!.cards[0].icon, 'shield');
  });

  it('Türkçe istemin hazır İngilizcesi bulunur; düzenlenmişse çeviri gerekir', () => {
    assert.equal(builtinEnglish(`  ${BACKGROUND_PRESETS[0].tr} `), BACKGROUND_PRESETS[0].en);
    assert.equal(builtinEnglish(PRODUCT_AD_SCENES.kasko.tr), PRODUCT_AD_SCENES.kasko.en);
    assert.equal(builtinEnglish('Kendi yazdığım bir sahne'), null);
    assert.equal(sceneKey('Bir  Sahne'), sceneKey('bir sahne'));
  });

  it('görsel istemi yazısız ve doğru oranlı', () => {
    const bg = adImagePrompt('A city at sunset.', 'background');
    assert.match(bg, /^A city at sunset\. /);
    assert.match(bg, /no text/);
    assert.match(bg, /4:5/);
    assert.match(adImagePrompt('A car', 'card'), /3:4/);
    assert.equal(stockQueryOf('A sleek dark navy modern sedan driving on a road'), 'sleek dark navy sedan');
  });

  it('çeviri yanıtı ayrıştırılır', () => {
    assert.equal(parseSceneTranslation('```json\n{"prompt":"A white boat in a calm bay"}\n```'), 'A white boat in a calm bay');
    assert.equal(parseSceneTranslation('{"prompt":""}'), null);
    assert.equal(parseSceneTranslation('yok'), null);
  });

  it('paylaşım metni isteği ve yedek metin', () => {
    const d = defaultAd(infos);
    const req = buildAdCaptionRequest(d, 'Örnek Sigorta');
    assert.match(req.user, /Kasko/);
    assert.match(req.system, /garanti/);
    const text = fallbackAdCaption(d, 'Örnek Sigorta');
    assert.match(text, /Trafik sigortası/);
    assert.deepEqual(findBannedPhrases(text), []);
  });

  it('kullanıcının düzenlediği ürün istemi kullanılır', () => {
    const kasko = infos.find((p) => p.id === 'kasko')!;
    assert.equal(cardFromProduct(kasko, { kasko: 'Kırmızı bir araba' }).scene, 'Kırmızı bir araba');
    assert.equal(cardFromProduct(kasko).icon, 'shield');
  });
});

describe('reklam yazı boyutu', () => {
  it('uzun başlık küçülür, kısa başlık taban boyutta kalır', async () => {
    const { fitSize, fitWordSize } = await import('../src/lib/ads/ads');
    assert.equal(fitSize('KISA', 940, 92), 92);
    assert.ok(fitSize('GÜVENCENİZ BİZİMLE', 940, 92, 0.7) < 80);
    assert.ok(fitWordSize('TAMAMLAYICI SAĞLIK SİGORTASI', 258, 42) < 42);
    assert.equal(fitWordSize('KASKO', 258, 42), 42);
  });
});

describe('kart başlığı', () => {
  it('uzun başlık bölünmeden sığar', async () => {
    const { fitTitle, estimateLines } = await import('../src/lib/ads/ads');
    const r = fitTitle('TAMAMLAYICI SAĞLIK SİGORTASI', 258, 42);
    assert.ok(estimateLines('TAMAMLAYICI SAĞLIK SİGORTASI', 258, r.size) <= r.lines);
    assert.ok(r.size >= 42 * 0.55);
    assert.deepEqual(fitTitle('KASKO', 258, 42), { size: 42, lines: 2 });
  });
});

describe('reklam şablonları', () => {
  it('eski kayıtlar Vitrin şablonuyla açılır; şablon kaydedilir', async () => {
    const { parseAd, defaultAd: def, AD_LAYOUTS, layoutInfo } = await import('../src/lib/ads/ads');
    const d = def(infos);
    const { layout: _l, ...old } = d;
    assert.equal(parseAd(JSON.stringify(old))!.layout, 'vitrin');
    assert.equal(parseAd(JSON.stringify({ ...d, layout: 'koyu' }))!.layout, 'koyu');
    assert.equal(parseAd(JSON.stringify({ ...d, layout: 'yok' }))!.layout, 'vitrin');
    assert.equal(AD_LAYOUTS.length, 5);
    assert.equal(layoutInfo('manset').cardImages, false);
  });
});

describe('reklam hikâyesi', () => {
  it('hikâye sürümü varsayılan açık; kapatılınca kaydedilir', async () => {
    const { parseAd, defaultAd: def } = await import('../src/lib/ads/ads');
    const d = def(infos);
    assert.equal(d.withStory, true);
    const { withStory: _w, ...old } = d;
    assert.equal(parseAd(JSON.stringify(old))!.withStory, true);
    assert.equal(parseAd(JSON.stringify({ ...d, withStory: false }))!.withStory, false);
  });
});

describe('reklam metinleri (yapay zekâ)', () => {
  it('istek ürün bilgilerini ve kuralları içerir; yanıt ayrıştırılıp uygulanır', async () => {
    const { buildAdCopyRequest, parseAdCopy, applyAdCopy, adProblems: probs, defaultAd: def } = await import('../src/lib/ads/ads');
    const d = def(infos);
    const req = buildAdCopyRequest(d, { agencyName: 'Örnek', brief: 'Yaz dönemi kasko', products: d.cards.map((c) => ({ title: c.title, facts: ['Bilgi A'] })) });
    assert.match(req.user, /Yaz dönemi kasko/);
    assert.match(req.user, /Bilgi A/);
    assert.match(req.system, /garanti/);
    const reply = JSON.stringify({ overline: 'Yolunuz açık olsun', headline: 'Yazın içi rahat', cards: ['A açıklama', 'B açıklama', 'C açıklama'], features: ['Hızlı teklif', 'Uzman destek'], ctaTitle: 'Teklif alın', ctaText: 'Size uygun teminatı birlikte seçelim.' });
    const copy = parseAdCopy(reply, d)!;
    assert.equal(copy.cards[1], 'B açıklama');
    const next = applyAdCopy(d, copy);
    assert.equal(next.headline, 'Yazın içi rahat');
    assert.equal(next.features.length, 2);
    assert.equal(next.features[0].icon, d.features[0].icon);
    assert.equal(next.cards[0].title, d.cards[0].title);
    assert.deepEqual(probs(next), []);
  });

  it('yasaklı ifade, "en uygun" ya da eksik yanıt reddedilir', async () => {
    const { parseAdCopy, defaultAd: def } = await import('../src/lib/ads/ads');
    const d = def(infos);
    const base = { overline: 'x', headline: 'Başlık', cards: [], features: [], ctaTitle: 'Teklif alın', ctaText: '' };
    assert.equal(parseAdCopy(JSON.stringify({ ...base, headline: 'Garantili güvence' }), d), null);
    assert.equal(parseAdCopy(JSON.stringify({ ...base, ctaText: 'En uygun teklif bizde' }), d), null);
    assert.equal(parseAdCopy(JSON.stringify({ ...base, headline: '' }), d), null);
    assert.equal(parseAdCopy('bozuk', d), null);
    assert.equal(parseAdCopy(JSON.stringify(base), d)!.cards[0], d.cards[0].text);
  });
});
