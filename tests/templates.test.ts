/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DayDefinition } from '../src/lib/calendar/engine';
import { allTemplates, parseCustomTemplates, setCustomTemplates, dateEyebrow, defaultHeadline, DEFAULT_TEMPLATE_PREFS, defaultTemplateFor, displayWebsite, effectiveTemplate, enabledTemplates, lineChunks, normalizeTemplateId, parseTemplatePrefs, readableOn, shade, TEMPLATES, termOf, titleSize, withAlpha, type TemplateId } from '../src/lib/templates/templates';

const DAYS: DayDefinition[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;

describe('şablonlar', () => {
  it('bozuk ayar varsayılana döner', () => {
    assert.equal(parseTemplatePrefs(null).defaultId, 'gradyan');
    assert.equal(parseTemplatePrefs(null).infoId, 'soru');
    assert.equal(parseTemplatePrefs('{bozuk').showLogo, true);
    assert.equal(parseTemplatePrefs('{"defaultId":"yok","showPhone":false,"v":5}').defaultId, 'gradyan');
    // Kaldırılan "Genel" şablonu tanınmaz, yerine varsayılan gelir.
    assert.equal(parseTemplatePrefs('{"defaultId":"genel","infoId":"genel","storyId":"genel","v":5}').defaultId, 'gradyan');
    assert.equal(parseTemplatePrefs('{"defaultId":"genel","infoId":"genel","storyId":"genel","v":5}').infoId, 'soru');
    assert.equal(parseTemplatePrefs('{"defaultId":"kose","infoId":"liste","variety":true,"v":4}').defaultId, 'kose');
    assert.equal(parseTemplatePrefs('{"defaultId":"kose","infoId":"liste","variety":true,"v":5}').infoId, 'liste');
    assert.equal(parseTemplatePrefs('{"defaultId":"kart","storyId":"cerceve","v":6}').storyId, 'cerceve');
    // Kapatılan şablonlar okunur, tanınmayanlar atılır.
    assert.deepEqual(parseTemplatePrefs('{"disabled":["kose","yok","kose","genel"],"v":4}').disabled, ['kose']);
    assert.equal(parseTemplatePrefs('{"variety":true,"v":5}').variety, true);
    assert.equal(parseTemplatePrefs(null).variety, false);
    // Eski (yalnızca klasik şablonların olduğu) kayıtlar modern varsayılana geçer, diğer tercihler korunur.
    assert.equal(parseTemplatePrefs('{"defaultId":"bant","showPhone":false}').defaultId, 'gradyan');
    assert.equal(parseTemplatePrefs('{}').logoPlate, 'none');
    assert.equal(parseTemplatePrefs('{"logoPlate":"light"}').logoPlate, 'light');
    assert.equal(parseTemplatePrefs('{"defaultId":"kose","showPhone":false}').showPhone, false);
  });

  it('kullanıcı şablonları: tanıtılınca geçerli, silinince varsayılana döner', () => {
    const list = parseCustomTemplates(JSON.stringify([{ id: 'ozel-a', name: ' Bandım ', fileName: 'x.png', aspect: 4, placement: 'alt', showHeadline: false }, { id: 'yanlis', fileName: 'y.png' }, null]));
    assert.equal(list.length, 1);
    assert.deepEqual([list[0].name, list[0].placement, list[0].group, list[0].showHeadline], ['Bandım', 'alt', 'gonderi', false]);
    setCustomTemplates(list);
    try {
      assert.equal(parseTemplatePrefs('{"defaultId":"ozel-a","v":6}').defaultId, 'ozel-a');
      assert.equal(allTemplates()[0].id, 'ozel-a');
      assert.equal(effectiveTemplate('ozel-a', DEFAULT_TEMPLATE_PREFS, 'milli'), 'ozel-a');
      assert.equal(enabledTemplates(DEFAULT_TEMPLATE_PREFS, 'gonderi')[0].id, 'ozel-a');
    } finally {
      setCustomTemplates([]);
    }
    assert.equal(parseTemplatePrefs('{"defaultId":"ozel-a","v":6}').defaultId, 'gradyan');
    assert.equal(effectiveTemplate('ozel-a', DEFAULT_TEMPLATE_PREFS, 'milli'), 'gradyan');
  });

  it('tarih etiketi ve renk yardımcıları', () => {
    assert.equal(dateEyebrow('2026-12-05'), '5 ARALIK');
    assert.equal(dateEyebrow('2027-01-01'), '1 OCAK');
    assert.equal(defaultHeadline({ name: 'Yılbaşı', start: '2026-12-31' }).eyebrow, '31 ARALIK');
    assert.equal(defaultHeadline({ name: 'Kasko', start: '2026-12-07', category: 'urun' }).eyebrow, undefined);
    assert.equal(shade('#FFFFFF', 0.5), '#808080');
    assert.equal(withAlpha('#2B59C3', 0.5), 'rgba(43,89,195,0.5)');
    assert.equal(TEMPLATES.length, 25);
    assert.deepEqual(TEMPLATES.filter((t) => t.group === 'gonderi').slice(0, 3).map((t) => t.id), ['gradyan', 'cam', 'dinamik']);
    assert.deepEqual(TEMPLATES.filter((t) => t.group === 'bilgi').map((t) => t.id), ['soru', 'liste', 'ikon', 'karusel', 'biliyor', 'sozlukkart']);
  });

  it('web adresi sadeleşir', () => {
    assert.equal(displayWebsite('https://www.ornek.com.tr/'), 'ornek.com.tr');
    assert.equal(displayWebsite('ornek.com'), 'ornek.com');
  });

  it('koyu zeminde beyaz, açık zeminde koyu yazı', () => {
    assert.equal(readableOn('#13233F'), '#FFFFFF');
    assert.equal(readableOn('#C8A24A'), '#13233F');
    assert.equal(readableOn('#FFFFFF'), '#13233F');
  });

  it('uzun başlıkta yazı küçülür', () => {
    assert.ok(titleSize('Yılbaşı') > titleSize('Atatürk\'ü Anma, Gençlik ve Spor Bayramı'));
  });

  it('anma günlerinde başlık kutlama içermez', () => {
    for (const d of DAYS.filter((x) => x.tone === 'solemn')) {
      const h = defaultHeadline(d);
      assert.doesNotMatch(h.subtitle, /kutlu|mutlu/i, d.id);
      assert.match(h.subtitle, /anıyoruz/, d.id);
    }
  });

  it('farkındalık günlerinde "kutlu olsun" yazmaz', () => {
    for (const id of ['dunya-kanser-gunu', 'deprem-haftasi', 'trafik-haftasi', 'kis-lastigi']) {
      const d = DAYS.find((x) => x.id === id)!;
      assert.equal(defaultHeadline(d).subtitle, '', id);
    }
  });

  it('içerik türüne göre şablon: ürün ve sözlükte bilgi kartı, görsele özel seçim korunur', () => {
    const p = DEFAULT_TEMPLATE_PREFS;
    assert.equal(effectiveTemplate(null, p, 'urun'), 'soru');
    assert.equal(effectiveTemplate(null, p, 'sozluk'), 'soru');
    assert.equal(effectiveTemplate(null, p, 'milli'), 'gradyan');
    assert.equal(effectiveTemplate('genel', p, 'milli'), 'gradyan');
    assert.equal(effectiveTemplate('cam', p, 'urun'), 'cam');
    assert.equal(effectiveTemplate('bant', p, 'milli'), 'bant');
    assert.equal(effectiveTemplate('ikon', p, 'urun'), 'ikon');
    assert.equal(normalizeTemplateId('yok'), null);
  });

  it('en az 20 şablon; kimlikler benzersiz', () => {
    assert.ok(TEMPLATES.length >= 20 && TEMPLATES.length <= 30, String(TEMPLATES.length));
    assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
    assert.ok(TEMPLATES.filter((t) => t.group === 'bilgi').length >= 5);
  });

  it('kapatılan varsayılan yerine grubun ilk açık şablonu kullanılır', () => {
    const p = { ...DEFAULT_TEMPLATE_PREFS, disabled: ['gradyan', 'soru'] as TemplateId[] };
    assert.equal(defaultTemplateFor(p, 'milli'), 'cam');
    assert.equal(defaultTemplateFor(p, 'urun'), 'liste');
    assert.deepEqual(enabledTemplates(p, 'bilgi').map((t) => t.id).includes('soru'), false);
  });

  it('çeşitlendirme: açık şablonlardan içeriğe göre sabit seçim, karusel hariç', () => {
    const p = { ...DEFAULT_TEMPLATE_PREFS, variety: true, disabled: TEMPLATES.filter((t) => !['cam', 'bant', 'soru', 'karusel'].includes(t.id)).map((t) => t.id) };
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const id = defaultTemplateFor(p, 'milli', `gun${i}|2026-12-0${i % 9}`);
      assert.ok(id === 'cam' || id === 'bant', id);
      seen.add(id);
      assert.equal(defaultTemplateFor(p, 'milli', `gun${i}|2026-12-0${i % 9}`), id);
      assert.equal(defaultTemplateFor(p, 'urun', `u${i}`), 'soru');
    }
    assert.equal(seen.size, 2);
    // Tohum yoksa varsayılan (kapalıysa grubun ilk açık şablonu).
    assert.equal(defaultTemplateFor(p, 'milli'), 'cam');
  });

  it('vurgulu başlık satırlara bölünür, sözlük terimi sadeleşir', () => {
    assert.deepEqual(lineChunks('Cumhuriyet Bayramımız Kutlu Olsun', 16), ['Cumhuriyet', 'Bayramımız Kutlu', 'Olsun']);
    assert.deepEqual(lineChunks('Kasko', 16), ['Kasko']);
    assert.equal(termOf('Muafiyet nedir?'), 'Muafiyet');
    assert.equal(termOf('Rücu ne demek?'), 'Rücu');
    assert.equal(termOf('Teminat'), 'Teminat');
  });
});
