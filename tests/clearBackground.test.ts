import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearPlainBackground } from '../src/lib/templates/clearBackground';
import { decodePng, encodePng } from '../src/lib/png';

function canvas(w: number, h: number, fill: [number, number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4);
  return { width: w, height: h, data };
}
function rect(p: ReturnType<typeof canvas>, x0: number, y0: number, x1: number, y1: number, c: [number, number, number, number]) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.data.set(c, (y * p.width + x) * 4);
}
const alpha = (p: ReturnType<typeof canvas>, x: number, y: number) => p.data[(y * p.width + x) * 4 + 3];

test('beyaz zeminli bant şablonu: bandın dışı saydam olur, bandın içindeki beyaz korunur', () => {
  const p = canvas(200, 200, [255, 255, 255, 255]);
  rect(p, 0, 160, 140, 200, [30, 60, 150, 255]); // bant
  rect(p, 60, 170, 130, 190, [255, 255, 255, 255]); // bant içindeki beyaz kart
  rect(p, 0, 0, 1, 200, [120, 120, 120, 255]); // ince çerçeve çizgisi
  assert.equal(clearPlainBackground(p), true);
  assert.equal(alpha(p, 100, 50), 0); // üst boşluk
  assert.equal(alpha(p, 190, 180), 0); // bandın sağı
  assert.equal(alpha(p, 90, 180), 255); // kart beyazı korunur
  assert.equal(alpha(p, 10, 180), 255);
});

test('zaten saydam ya da tamamen dolu şablonlara dokunulmaz', () => {
  const t = canvas(100, 100, [0, 0, 0, 0]);
  rect(t, 0, 80, 100, 100, [30, 60, 150, 255]);
  assert.equal(clearPlainBackground(t), false);
  const full = canvas(100, 100, [255, 255, 255, 255]);
  rect(full, 5, 5, 95, 95, [30, 60, 150, 255]);
  assert.equal(clearPlainBackground(full), false);
});

test('PNG yazıcı: yazılan PNG geri okunur', () => {
  const p = canvas(7, 5, [10, 20, 30, 255]);
  rect(p, 2, 1, 5, 4, [200, 100, 50, 0]);
  const back = decodePng(encodePng(p));
  assert.equal(back.width, 7);
  assert.deepEqual(Array.from(back.data), Array.from(p.data));
});
