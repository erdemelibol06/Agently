/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { applyAllDayScenes, applyDayScenes, cleanScenes, MAX_DAY_SCENES, parseDayScenes, sameScenes, sceneProblems, scenesOf, stockFromScene } from '../src/lib/calendar/dayScenes';
import type { DayDefinition } from '../src/lib/calendar/engine';
import { briefFromVisual, type DayContext } from '../src/lib/ai/prompts';

const DAYS = (JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')) as { days: DayDefinition[] }).days;
const day = (id: string) => DAYS.find((d) => d.id === id)!;
const ctx = (d: DayDefinition): DayContext => ({ name: d.name, dateText: '', category: d.category, solemn: d.tone === 'solemn', visual: d.visual });
const custom: DayDefinition = { id: 'ozel-1', name: 'Acentemizin 20. yılı', category: 'ozel', rule: { type: 'fixed', month: 5, day: 3 } };

describe('özel gün sahneleri', () => {
  it('kayıt okunur, bozuk kayıt boş sayılır', () => {
    assert.deepEqual(parseDayScenes(null), {});
    assert.deepEqual(parseDayScenes('bozuk'), {});
    assert.deepEqual(parseDayScenes('[1]'), {});
    assert.deepEqual(parseDayScenes('{"a":["  x  y ", "", "X Y"],"b":[],"c":"z"}'), { a: ['x y'] });
  });

  it('temizlik: boşluk, tekrar ve üst sınır', () => {
    assert.deepEqual(cleanScenes([' a  b ', 'A B', '', 'c']), ['a b', 'c']);
    assert.equal(cleanScenes(Array.from({ length: 20 }, (_, i) => `scene ${i}`)).length, MAX_DAY_SCENES);
  });

  it('düzenleme ekranı günün şu anki sahneleriyle açılır', () => {
    const d = day('29-ekim');
    const list = scenesOf(d);
    assert.equal(list[0], d.visual!.scene);
    assert.equal(list.length, 1 + (d.visual!.scenes?.length ?? 0));
    assert.deepEqual(scenesOf(custom), []);
  });

  it('kayıt yoksa gün değişmez; hazır sahnelerle aynı liste aynı sonucu verir', () => {
    const d = day('29-ekim');
    assert.equal(applyDayScenes(d, undefined), d);
    assert.equal(applyDayScenes(d, ['  ']), d);
    const same = applyDayScenes(d, scenesOf(d));
    assert.equal(same.visual!.stock, d.visual!.stock);
    assert.deepEqual(same.visual!.scenes, d.visual!.scenes);
    assert.ok(sameScenes(scenesOf(d), [...scenesOf(d)]));
  });

  it('kullanıcı sahneleri hazır sahnelerin yerine geçer, fotoğraf ve yer ayarı korunur', () => {
    const d = day('ataturk-ankarada');
    const out = applyDayScenes(d, ['a snowy hill town with an ancient citadel at dawn, sepia', 'old train station in winter, sepia']);
    assert.equal(out.visual!.scene, 'a snowy hill town with an ancient citadel at dawn, sepia');
    assert.equal(out.visual!.scenes!.length, 1);
    assert.deepEqual(out.visual!.photo, d.visual!.photo);
    assert.equal(out.visual!.album, d.visual!.album);
    assert.deepEqual(out.visual!.places, d.visual!.places);
    assert.equal(d.visual!.scenes!.length, 3, 'hazır tanım değiştirilmez');
  });

  it('acenteye özel güne sahne yazılınca görsel isteği bu sahnelerden gelir', () => {
    const [out] = applyAllDayScenes([custom], { 'ozel-1': ['a modern insurance office decorated with balloons and a big anniversary cake', 'a team seen from behind toasting in a bright office'] });
    assert.ok(out.visual);
    assert.equal(out.visual!.stock, 'modern insurance office decorated');
    const prompts = [0, 1, 2].map((v) => briefFromVisual(ctx(out), v)!.imagePrompt);
    assert.ok(prompts.some((p) => /anniversary cake/.test(p)));
    assert.ok(prompts.some((p) => /toasting/.test(p)));
  });

  it('stok kelimeleri ve kısa sahne uyarısı', () => {
    assert.equal(stockFromScene('A family, seen from behind, at the beach'), 'family seen behind beach');
    assert.deepEqual(sceneProblems(['a long enough scene here', 'kısa', '']), ['2. sahne çok kısa; görselde ne olacağını birkaç kelimeyle anlatın.']);
  });
});
