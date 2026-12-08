/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DayDefinition } from '../src/lib/calendar/engine';
import { buildHashtags, parseHashtagPrefs, parseTagList, toTag } from '../src/lib/hashtags';

const DAYS: DayDefinition[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;
const prefs = { fixed: [], local: ['Ankara', 'Sincan'], max: 5 };
const tagsFor = (id: string, agencyName = 'Örnek Sigorta') => {
  const d = DAYS.find((x) => x.id === id)!;
  return buildHashtags({ dayName: d.name, category: d.category, description: d.description, solemn: d.tone === 'solemn', dayTags: d.tags, agencyName, prefs });
};

describe('hashtag', () => {
  it('Türkçe karakterleri korur, kesme ve noktalamayı atar', () => {
    assert.equal(toTag("Atatürk'ü Anma Günü"), '#AtatürküAnmaGünü');
    assert.equal(toTag('öğretmenler günü'), '#ÖğretmenlerGünü');
    assert.equal(toTag('ilk gün'), '#İlkGün');
    assert.equal(toTag('  '), null);
  });

  it('kullanıcı listesi ayrıştırılır', () => {
    assert.deepEqual(parseTagList('Ankara, #Sincan #Etimesgut\nYenikent'), ['#Ankara', '#Sincan', '#Etimesgut', '#Yenikent']);
  });

  it('anma günlerinde sigorta ürünü etiketi yok', () => {
    for (const d of DAYS.filter((x) => x.tone === 'solemn')) {
      const tags = tagsFor(d.id);
      assert.ok(!tags.some((t) => /Sigortası|Kasko|DASK|#Sigorta$/.test(t)), `${d.id}: ${tags.join(' ')}`);
    }
  });

  it('dini ve milli günlerde ürün etiketi yok', () => {
    for (const d of DAYS.filter((x) => x.category === 'dini' || x.category === 'milli')) {
      assert.ok(!tagsFor(d.id).some((t) => /Sigortası|Kasko|DASK/.test(t)), d.id);
    }
  });

  it('konuya göre ürün etiketi eklenir', () => {
    assert.ok(tagsFor('deprem-haftasi').includes('#DASK'));
    assert.ok(tagsFor('trafik-haftasi').includes('#TrafikSigortası'));
    assert.ok(tagsFor('kis-lastigi').includes('#TrafikSigortası'));
    assert.ok(!tagsFor('ogretmenler-gunu').some((t) => /Kasko|Trafik/.test(t)));
  });

  it('acente ve yerel etiketler eklenir, tekrar yok, sınır aşılmaz', () => {
    const tags = tagsFor('deprem-haftasi');
    assert.ok(tags.includes('#ÖrnekSigorta'));
    assert.ok(tags.includes('#Ankara'));
    assert.equal(new Set(tags.map((t) => t.toLocaleLowerCase('tr'))).size, tags.length);
    const few = buildHashtags({ dayName: 'Deprem Haftası', category: 'sigorta', prefs: { fixed: [], local: ['a1', 'b2', 'c3'], max: 3 } });
    assert.equal(few.length, 3);
  });

  it('her günün etiketleri geçerli', () => {
    for (const d of DAYS) {
      for (const t of tagsFor(d.id)) assert.match(t, /^#[0-9A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû]+$/, `${d.id}: ${t}`);
    }
  });

  it('bozuk ayar varsayılana döner', () => {
    assert.equal(parseHashtagPrefs('{x').max, 5);
    assert.equal(parseHashtagPrefs('{"max":12}').max, 5);
    assert.deepEqual(parseHashtagPrefs('{"local":["Ankara",3]}').local, ['Ankara']);
  });
});

import { mergeTags, reduceTags, suggestLocalTags, MAX_TOTAL_TAGS } from '../src/lib/hashtags';
import { captionOf } from '../src/lib/caption';

describe('konum, sınırlar ve gündem', () => {
  it('adresten mahalle, ilçe ve il çıkarılır', () => {
    assert.deepEqual(suggestLocalTags(['Yenikent Mah. Atatürk Cad. No:5 Sincan/Ankara', 'Etimesgut / ANKARA']), ['Yenikent', 'Sincan', 'Ankara', 'Etimesgut']);
    assert.deepEqual(suggestLocalTags(['', 'Merkez']), []);
  });

  it('ayarlarda konum yoksa adresten gelenler kullanılır; en fazla 5, konuyla ilgili olanlar önce', () => {
    const tags = buildHashtags({ dayName: 'Dünya Sağlık Günü', category: 'sigorta', prefs: { fixed: [], local: [], max: 15 }, addressLocal: ['Sincan', 'Ankara'], agencyName: 'Örnek Sigorta' });
    assert.deepEqual(tags, ['#DünyaSağlıkGünü', '#SağlıkSigortası', '#Sincan', '#ÖrnekSigorta', '#TamamlayıcıSağlık']);
  });

  it('deprem haftası: gün, ürün, konum, acente', () => {
    assert.deepEqual(tagsFor('deprem-haftasi').length, MAX_TOTAL_TAGS);
    assert.equal(tagsFor('deprem-haftasi')[0].startsWith('#Deprem'), true);
  });

  it('dolgu etiketi hiç eklenmez', () => {
    for (const d of DAYS) assert.ok(!tagsFor(d.id).some((t) => ['#SigortaAcentesi', '#Bilgilendirme', '#FarkındalıkGünü'].includes(t)), d.id);
  });

  it('gündem etiketi korunur, toplam 5 geçmez', () => {
    const base = Array.from({ length: 6 }, (_, i) => `#Etiket${i}`).join(' ');
    const merged = mergeTags(base, '#MilliMaç #Yağmur').split(' ');
    assert.equal(merged.length, MAX_TOTAL_TAGS);
    assert.ok(merged.includes('#MilliMaç') && !merged.includes('#Yağmur'));
  });

  it('eski 10–15 etiketli içerik: dolgu atılır, konuyla ilgililer kalır', () => {
    const old = ['#DepremHaftası', '#DepremeHazırlık', '#Ankara', '#Sincan', '#DASK', '#KonutSigortası', '#Sigorta', '#ÖrnekSigorta', '#SigortaAcentesi', '#Bilgilendirme'];
    assert.deepEqual(reduceTags(old, { fixed: [], local: ['Ankara', 'Sincan'], agencyName: 'Örnek Sigorta' }), ['#DepremHaftası', '#DASK', '#Ankara', '#ÖrnekSigorta', '#KonutSigortası']);
  });

  it('paylaşım metni: açıklama, boş satır, etiketler', () => {
    assert.equal(captionOf({ body: ' Merhaba ', hashtags: '#A #B' }), 'Merhaba\n\n#A #B');
    assert.equal(captionOf({ body: 'Merhaba', hashtags: '#Ankara', agendaTags: '#Kar' }), 'Merhaba\n\n#Ankara #Kar');
    assert.equal(captionOf({ body: '', hashtags: '' }), '');
  });
});

import { contactLines } from '../src/lib/caption';

describe('iletişim satırları', () => {
  const c = { phone: '0312 270 11 11', website: 'https://www.elibollarsigorta.com/' };
  it('metin, iletişim, etiketler sırasıyla', () => {
    assert.equal(captionOf({ body: 'Merhaba', hashtags: '#A' }, c), 'Merhaba\n\n📱 WhatsApp: 0312 270 11 11\n🌐 www.elibollarsigorta.com\n\n#A');
    assert.equal(captionOf({ body: 'Merhaba', hashtags: '' }, c), 'Merhaba\n\n📱 WhatsApp: 0312 270 11 11\n🌐 www.elibollarsigorta.com');
  });
  it('metinde zaten geçen numara ya da site tekrar yazılmaz; boş bilgi yazılmaz', () => {
    assert.equal(contactLines(c, 'Bize 0312 270 11 11 numarasından ulaşın'), '🌐 www.elibollarsigorta.com');
    assert.equal(contactLines(c, 'Bize (312) 2701111 ve elibollarsigorta.com'), '');
    assert.equal(contactLines({ phone: '', website: '' }, 'x'), '');
    assert.equal(contactLines(null, 'x'), '');
  });
});

import { trimTagsToLimit } from '../src/lib/hashtags';
import { countHashtags } from '../src/lib/social/meta';

describe('hashtag sınırı', () => {
  it('sayım ve sınıra indirme', () => {
    assert.equal(countHashtags('Merhaba #Kasko\n\n#kasko #Trafik #A'), 3);
    const T = '#kasko #trafik #dask #konut #saglik #isyeri #ferdi';
    assert.equal(trimTagsToLimit({ body: 'Metin', hashtags: T }, 5), '#Kasko #Trafik #Dask #Konut #Saglik');
    assert.equal(trimTagsToLimit({ body: 'Metin #ankara', hashtags: T }, 5), '#Kasko #Trafik #Dask #Konut');
    assert.equal(trimTagsToLimit({ body: 'Metin', hashtags: '#kasko #trafik #dask #konut', agendaTags: '#kar #yol' }, 5), '#Kasko #Trafik #Dask #Konut #Kar');
  });
});

import { trendHashtag } from '../src/lib/hashtags';

describe('gündem konusunun etiketi', () => {
  it('kısa konudan etiket, haber başlığından etiket yok', () => {
    assert.equal(trendHashtag('GTA 6'), '#GTA6');
    assert.equal(trendHashtag('Galatasaray - Fenerbahçe'), '#GalatasarayFenerbahçe');
    assert.equal(trendHashtag("Ankara'da okullar yarın tatil mi edildi"), null);
    assert.equal(trendHashtag('  '), null);
  });
});

import { parseMetaConfig, shouldShareFacebookStory, parseShareDefaults } from '../src/lib/social/meta';

describe('Facebook hikâyesi', () => {
  const cfg = { fbStory: true };
  const now = Date.parse('2026-12-08T12:00:00Z');
  const p = { storyFile: 's.jpg', kind: 'image', fbStatus: 'published', fbAt: '2026-12-08T10:00:00Z' };
  it('yayınlanmış, hikâye görseli olan, 6 saat içindeki gönderi; bir kez', () => {
    assert.equal(shouldShareFacebookStory(cfg, p, false, now), true);
    assert.equal(shouldShareFacebookStory(cfg, p, true, now), false);
    assert.equal(shouldShareFacebookStory(cfg, { ...p, fbAt: '2026-12-08T04:00:00Z' }, false, now), false);
    assert.equal(shouldShareFacebookStory(cfg, { ...p, fbStatus: 'scheduled' }, false, now), false);
    assert.equal(shouldShareFacebookStory(cfg, { ...p, kind: 'video' }, false, now), false);
    assert.equal(shouldShareFacebookStory(cfg, { ...p, storyFile: null }, false, now), false);
    assert.equal(shouldShareFacebookStory({ fbStory: false }, p, false, now), false);
  });
  it('yayın zamanı bilinmeyen eski gönderide paylaşılmaz; planlı saat geç olanıysa o esas alınır', () => {
    assert.equal(shouldShareFacebookStory(cfg, { ...p, fbAt: null }, false, now), false);
    // Facebook oluşturma anını (2 gün önce) verdi, gönderi 1 saat önce yayınlanacak şekilde planlıydı.
    assert.equal(shouldShareFacebookStory(cfg, { ...p, fbAt: '2026-12-06T10:00:00Z', scheduledMs: now - 3600_000 }, false, now), true);
    assert.equal(shouldShareFacebookStory(cfg, { ...p, fbAt: null, scheduledMs: now - 3600_000 }, false, now), true);
    assert.equal(shouldShareFacebookStory(cfg, { ...p, fbAt: null, scheduledMs: now - 8 * 3600_000 }, false, now), false);
    // Yarına planlı gönderi bugün hemen paylaşıldı.
    assert.equal(shouldShareFacebookStory(cfg, { ...p, scheduledMs: now + 24 * 3600_000 }, false, now), true);
  });
  it('ayar: Facebook hikâyesi varsayılan açık', () => {
    assert.equal(parseMetaConfig(JSON.stringify({ pageId: '1' }))!.fbStory, true);
    assert.equal(parseMetaConfig(JSON.stringify({ pageId: '1', fbStory: false }))!.fbStory, false);
  });
});

describe('Paylaşım tercihleri (kurulum sihirbazı)', () => {
  it('varsayılan: iki hikâye açık, en fazla 5 hashtag; geçersiz değerler düzeltilir', () => {
    assert.deepEqual(parseShareDefaults(null), { igStory: true, fbStory: true, igMaxTags: 5 });
    assert.deepEqual(parseShareDefaults('{"igStory":false,"fbStory":false,"igMaxTags":10}'), { igStory: false, fbStory: false, igMaxTags: 10 });
    assert.equal(parseShareDefaults('{"igMaxTags":7}').igMaxTags, 5);
    assert.equal(parseShareDefaults('bozuk').igStory, true);
  });
});
