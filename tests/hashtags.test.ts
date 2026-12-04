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
