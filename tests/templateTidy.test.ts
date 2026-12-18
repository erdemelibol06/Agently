import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tidyTemplate } from '../src/lib/templates/clearBackground';
import { polishLogo } from '../src/lib/templates/logoPolish';
import { upscale2x } from '../src/lib/templates/upscale';

type C = [number, number, number, number];
function canvas(w: number, h: number, fill: C) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4);
  return { width: w, height: h, data };
}
function rect(p: ReturnType<typeof canvas>, x0: number, y0: number, x1: number, y1: number, c: C) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.data.set(c, (y * p.width + x) * 4);
}
const px = (p: { width: number; data: Uint8Array }, x: number, y: number) => [...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];

test('kare görseldeki alt bant: kırpılır, banda çevrilir, kenardaki koyu çizgi atılır', () => {
  const p = canvas(400, 400, [0, 0, 0, 0]);
  rect(p, 0, 330, 280, 380, [250, 250, 250, 255]); // bant (kirli beyaz)
  rect(p, 0, 330, 2, 380, [20, 20, 20, 255]); // soldaki koyu çizgi
  rect(p, 40, 340, 120, 370, [30, 60, 150, 255]); // logo
  const r = tidyTemplate(p)!;
  assert.equal(r.placement, 'alt');
  assert.equal(r.pixels.height, 50);
  // koyu çizgi kırpıldı; asıl boyutu ve yeri korunur
  assert.ok(px(r.pixels, 0, 10)[0] > 200);
  assert.equal(r.pixels.width, 278);
  assert.equal(r.align, 'sol');
  assert.ok(Math.abs(r.natural - 278 / 400) < 0.001);
  // kirli beyaz temizlendi
  assert.deepEqual(px(r.pixels, 200, 10), [255, 255, 255, 255]);
});

test('dar köşe logosu yatayda büyütülmez; dolu tam çerçeveye dokunulmaz', () => {
  const p = canvas(400, 400, [0, 0, 0, 0]);
  rect(p, 300, 350, 390, 395, [30, 60, 150, 255]);
  const r = tidyTemplate(p)!;
  assert.equal(r.placement, 'alt');
  assert.equal(r.pixels.width, 400);
  const full = canvas(100, 125, [30, 60, 150, 255]);
  assert.equal(tidyTemplate(full), null);
});

test('logo: çerçeve dışındaki köşe beyazları saydam olur, içi korunur', () => {
  const p = canvas(100, 60, [255, 255, 255, 255]);
  rect(p, 2, 2, 98, 4, [30, 60, 150, 255]);
  rect(p, 2, 56, 98, 58, [30, 60, 150, 255]);
  rect(p, 2, 2, 4, 58, [30, 60, 150, 255]);
  rect(p, 96, 2, 98, 58, [30, 60, 150, 255]);
  rect(p, 20, 20, 80, 40, [30, 60, 150, 255]);
  const r = polishLogo(p)!;
  assert.equal(r.width, 96);
  assert.equal(r.height, 56);
  assert.equal(px(r, 10, 10)[3], 255); // çerçeve içi beyaz korunur
});

test('çerçevesiz beyaz zeminli logonun zemini silinmez', () => {
  const p = canvas(100, 60, [255, 255, 255, 255]);
  rect(p, 30, 20, 70, 40, [30, 60, 150, 255]);
  const r = polishLogo(p);
  assert.equal(r, null);
});

test('2 kat büyütme: boyut iki katı, düz renk ve saydam alan korunur', () => {
  const p = canvas(20, 10, [0, 0, 0, 0]);
  rect(p, 0, 0, 10, 10, [30, 60, 150, 255]);
  const r = upscale2x(p);
  assert.equal(r.width, 40);
  assert.equal(r.height, 20);
  assert.deepEqual(px(r, 4, 10), [30, 60, 150, 255]);
  assert.equal(px(r, 36, 10)[3], 0);
});
