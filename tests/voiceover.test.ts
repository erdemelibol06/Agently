/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findBannedPhrases } from '../src/lib/ai/prompts';
import { HOLD, holdStart, journeyDuration, scene3dFor, SCENE_3D_PRODUCTS, timelineAt } from '../src/lib/scenes3d/catalog';
import { narrationTexts, placeSegments, planVoiced, splitSegments } from '../src/lib/voiceover';

const RATE = 8000;
/** Konuşma yerine ton, aralarda sessizlik: [ses, sessizlik, ses, ...] saniye. */
function fake(parts: number[]): Float32Array {
  const out = new Float32Array(Math.round(parts.reduce((a, b) => a + b, 0) * RATE));
  let at = 0;
  parts.forEach((p, k) => {
    const len = Math.round(p * RATE);
    if (k % 2 === 0) for (let i = 0; i < len; i++) out[at + i] = 0.4 * Math.sin(i / 3);
    at += len;
  });
  return out;
}

describe('3D video seslendirmesi', () => {
  it('her ürünün metni yasaklı ifade içermez ve bölüm sayısı doğru', () => {
    for (const id of SCENE_3D_PRODUCTS) {
      const def = scene3dFor(id)!;
      const t = narrationTexts(def, 'Örnek Sigorta');
      assert.equal(t.length, def.chapters.length + 3);
      assert.deepEqual(findBannedPhrases(t.join(' ')), [], id);
    }
  });

  it('uzun duraklamalardan bölümler ayrılır; cümle içi kısa duraklar bölmez', () => {
    // 3 bölüm: ikincisinin içinde 0,3 sn kısa durak var; bölümler arası 1 sn.
    const s = fake([1.5, 1.0, 1.2, 0.3, 1.4, 1.0, 2.0]);
    const segs = splitSegments(s, RATE, [15, 26, 20]);
    assert.equal(segs.length, 3);
    assert.ok(Math.abs(segs[0].end - 1.55) < 0.1);
    assert.ok(Math.abs(segs[1].start - 2.45) < 0.1 && Math.abs(segs[1].end - 5.45) < 0.1);
    assert.ok(Math.abs(segs[2].start - 6.35) < 0.1);
  });

  it('duraklama bulunamazsa yine istenen sayıda, sıralı bölüm verir', () => {
    const segs = splitSegments(fake([6]), RATE, [1, 1, 1]);
    assert.equal(segs.length, 3);
    for (let k = 1; k < 3; k++) assert.ok(segs[k].start >= segs[k - 1].end - 0.11);
  });

  it('duraklar cümle bitene kadar bekler; her bölüm kendi durağında başlar', () => {
    const n = 4;
    const durs = [2, 5, 1.5, 6, 4, 2.5, 3];
    const p = planVoiced(durs, n, { intro: 1.6, outro: 3.5 });
    assert.equal(p.holds.length, n + 1);
    assert.ok(p.holds[0] >= 5.4 && p.holds[1] === HOLD);
    assert.ok(Math.abs(p.total - (p.intro + journeyDuration(n, p.holds) + p.outro)) < 1e-9);
    for (let i = 1; i <= n; i++) {
      const local = p.place[i] - p.intro;
      assert.equal(timelineAt(local + 0.01, n, p.holds).caption, i);
      assert.equal(timelineAt(local + durs[i], n, p.holds).caption, i, `durak ${i} cümle bitmeden kapanmamalı`);
    }
    assert.ok(Math.abs(p.place[n + 1] - p.intro - holdStart(n + 1, p.holds) - 0.15) < 1e-9);
    assert.ok(p.place[n + 2] + durs[n + 2] <= p.total);
  });

  it('bölümler videonun uzunluğunda tek ize yerleşir', () => {
    const s = fake([1, 1, 1]);
    const out = placeSegments(s, RATE, [{ start: 0, end: 1 }, { start: 2, end: 3 }], [0.5, 4], 6);
    assert.equal(out.length, 6 * RATE);
    assert.equal(out[Math.round(0.2 * RATE)], 0);
    assert.notEqual(out[Math.round(1 * RATE)], 0);
    assert.notEqual(out[Math.round(4.5 * RATE)], 0);
  });
});
