/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DayDefinition } from '../src/lib/calendar/engine';
import { defaultHeadline, displayWebsite, parseTemplatePrefs, readableOn, titleSize } from '../src/lib/templates/templates';

const DAYS: DayDefinition[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;

describe('şablonlar', () => {
  it('bozuk ayar varsayılana döner', () => {
    assert.equal(parseTemplatePrefs(null).defaultId, 'bant');
    assert.equal(parseTemplatePrefs('{bozuk').showLogo, true);
    assert.equal(parseTemplatePrefs('{"defaultId":"yok","showPhone":false}').defaultId, 'bant');
    assert.equal(parseTemplatePrefs('{"defaultId":"kose","showPhone":false}').showPhone, false);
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
