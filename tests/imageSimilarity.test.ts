import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, sameImage, uniqueByFingerprint } from '../src/lib/imageSimilarity';

/** Yapay görsel: degrade + isteğe bağlı koyu dikdörtgen (yazı gibi) + gürültü. */
function img(w: number, h: number, opts: { box?: [number, number, number, number]; noise?: number; seed?: number } = {}) {
  const data = new Uint8Array(w * h * 4);
  let s = opts.seed ?? 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let v = (x / w) * 200 + (y / h) * 40;
      const b = opts.box;
      if (b && x >= b[0] * w && x < b[2] * w && y >= b[1] * h && y < b[3] * h) v = 20;
      v += (opts.noise ?? 0) * rnd();
      data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, Math.round(v)));
      data[i + 3] = 255;
    }
  return { width: w, height: h, data };
}

describe('tekrar eden görsel', () => {
  it('aynı görselin farklı boyutlu / gürültülü kopyası aynı sayılır', () => {
    assert.equal(sameImage(fingerprint(img(64, 80)), fingerprint(img(32, 40, { noise: 4 }))), true);
  });
  it('aynı zeminde yazısı farklı slayt ayrı sayılır', () => {
    const a = fingerprint(img(64, 80, { box: [0.1, 0.1, 0.5, 0.2] }));
    const b = fingerprint(img(64, 80, { box: [0.5, 0.6, 0.9, 0.7] }));
    assert.equal(sameImage(a, b), false);
  });
  it('ilk görülen kalır, aynı dosya adı da tekrar sayılır, parmak izi yoksa kalır', () => {
    const f1 = fingerprint(img(64, 80));
    const f2 = fingerprint(img(48, 60, { noise: 3 }));
    const f3 = fingerprint(img(64, 80, { box: [0.2, 0.2, 0.8, 0.5] }));
    const r = uniqueByFingerprint([
      { item: 'a', key: 'a', fp: f1 },
      { item: 'b', key: 'b', fp: f2 },
      { item: 'c', key: 'c', fp: f3 },
      { item: 'a2', key: 'a', fp: null },
      { item: 'd', key: 'd', fp: null },
    ]);
    assert.deepEqual(r.keep, ['a', 'c', 'd']);
    assert.deepEqual(r.dropped, ['b', 'a2']);
  });
});
