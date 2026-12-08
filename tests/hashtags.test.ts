/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DayDefinition } from '../src/lib/calendar/engine';
import { buildHashtags, parseHashtagPrefs, parseTagList, toTag } from '../src/lib/hashtags';

const DAYS: DayDefinition[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;
const prefs = { fixed: [], local: ['Ankara', 'Sincan'], max: 12 };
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
    assert.ok(tagsFor('trafik-haftasi').includes('#Kasko'));
    assert.ok(tagsFor('kis-lastigi').includes('#Kasko'));
    assert.ok(!tagsFor('ogretmenler-gunu').includes('#Kasko'));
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
    assert.equal(parseHashtagPrefs('{x').max, 12);
    assert.deepEqual(parseHashtagPrefs('{"local":["Ankara",3]}').local, ['Ankara']);
  });
});

import { mergeTags, suggestLocalTags, MAX_TOTAL_TAGS, MIN_TAGS } from '../src/lib/hashtags';
import { captionOf } from '../src/lib/caption';

describe('konum, sınırlar ve gündem', () => {
  it('adresten mahalle, ilçe ve il çıkarılır', () => {
    assert.deepEqual(suggestLocalTags(['Yenikent Mah. Atatürk Cad. No:5 Sincan/Ankara', 'Etimesgut / ANKARA']), ['Yenikent', 'Sincan', 'Ankara', 'Etimesgut']);
    assert.deepEqual(suggestLocalTags(['', 'Merkez']), []);
  });

  it('ayarlarda konum yoksa adresten gelenler kullanılır, en az 10 etiket olur', () => {
    const tags = buildHashtags({ dayName: 'Dünya Sağlık Günü', category: 'sigorta', prefs: { fixed: [], local: [], max: 15 }, addressLocal: ['Sincan', 'Ankara'] });
    assert.ok(tags.includes('#Sincan') && tags.includes('#Ankara'));
    assert.ok(tags.length >= MIN_TAGS && tags.length <= MAX_TOTAL_TAGS, String(tags.length));
    assert.ok(tags.indexOf('#Sincan') < tags.indexOf('#Sigorta'), 'konum etiketleri ürün etiketlerinden önce');
  });

  it('anma günlerinde dolgu etiketi eklenmez', () => {
    const tags = buildHashtags({ dayName: '10 Kasım', category: 'milli', solemn: true, prefs: { fixed: [], local: ['Ankara'], max: 15 } });
    assert.ok(!tags.includes('#SigortaAcentesi'));
  });

  it('gündem etiketleri korunur, toplam 15 geçmez', () => {
    const base = Array.from({ length: 14 }, (_, i) => `#Etiket${i}`).join(' ');
    const merged = mergeTags(base, '#MilliMaç #Yağmur #Etiket1').split(' ');
    assert.equal(merged.length, MAX_TOTAL_TAGS);
    assert.ok(merged.includes('#MilliMaç') && merged.includes('#Yağmur'));
    assert.equal(merged.filter((t) => t === '#Etiket1').length, 1);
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
