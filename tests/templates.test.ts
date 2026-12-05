/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DayDefinition } from '../src/lib/calendar/engine';
import { dateEyebrow, defaultHeadline, displayWebsite, parseTemplatePrefs, readableOn, shade, TEMPLATES, titleSize, withAlpha } from '../src/lib/templates/templates';

const DAYS: DayDefinition[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;

describe('şablonlar', () => {
  it('bozuk ayar varsayılana döner', () => {
    assert.equal(parseTemplatePrefs(null).defaultId, 'gradyan');
    assert.equal(parseTemplatePrefs('{bozuk').showLogo, true);
    assert.equal(parseTemplatePrefs('{"defaultId":"yok","showPhone":false,"v":2}').defaultId, 'gradyan');
    assert.equal(parseTemplatePrefs('{"defaultId":"kose","v":2}').defaultId, 'kose');
    // Eski (yalnızca klasik şablonların olduğu) kayıtlar modern varsayılana geçer, diğer tercihler korunur.
    assert.equal(parseTemplatePrefs('{"defaultId":"bant","showPhone":false}').defaultId, 'gradyan');
    assert.equal(parseTemplatePrefs('{}').logoPlate, 'none');
    assert.equal(parseTemplatePrefs('{"logoPlate":"light"}').logoPlate, 'light');
    assert.equal(parseTemplatePrefs('{"defaultId":"kose","showPhone":false}').showPhone, false);
  });

  it('tarih etiketi ve renk yardımcıları', () => {
    assert.equal(dateEyebrow('2026-12-05'), '5 ARALIK');
    assert.equal(dateEyebrow('2027-01-01'), '1 OCAK');
    assert.equal(defaultHeadline({ name: 'Yılbaşı', start: '2026-12-31' }).eyebrow, '31 ARALIK');
    assert.equal(defaultHeadline({ name: 'Kasko', start: '2026-12-07', category: 'urun' }).eyebrow, undefined);
    assert.equal(shade('#FFFFFF', 0.5), '#808080');
    assert.equal(withAlpha('#2B59C3', 0.5), 'rgba(43,89,195,0.5)');
    assert.ok(TEMPLATES.filter((t) => t.group === 'modern').length >= 4);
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
});
