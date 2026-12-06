/// <reference types="node" />
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { describe, it } from 'node:test';
import { decodePng } from '../src/lib/png';
import { darkenForText, extractPalette, readableOnWhiteText } from '../src/lib/brandColors';

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** RGBA PNG; satırlar sırayla filtre 0..4 ile kodlanır (çözücünün tüm filtreleri denenir). */
function png(w: number, h: number, pixel: (x: number, y: number) => [number, number, number, number]): Uint8Array {
  const rows: Buffer[] = [];
  let prev = Buffer.alloc(w * 4);
  for (let y = 0; y < h; y++) {
    const line = Buffer.alloc(w * 4);
    for (let x = 0; x < w; x++) Buffer.from(pixel(x, y)).copy(line, x * 4);
    const f = y % 5;
    const enc = Buffer.alloc(w * 4);
    for (let i = 0; i < line.length; i++) {
      const a = i >= 4 ? line[i - 4] : 0;
      const b = prev[i];
      const c = i >= 4 ? prev[i - 4] : 0;
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = b;
      else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      enc[i] = (line[i] - pred) & 255;
    }
    rows.push(Buffer.concat([Buffer.from([f]), enc]));
    prev = line;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]));
}

describe('logodan marka renkleri', () => {
  it('PNG çözücü tüm filtreleri doğru açar', () => {
    const px = decodePng(png(7, 10, (x, y) => [x * 30, y * 20, (x + y) * 10, 255 - x]));
    assert.equal(px.width, 7);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 7; x++) {
      const o = (y * 7 + x) * 4;
      assert.deepEqual([...px.data.slice(o, o + 4)], [x * 30, y * 20, (x + y) * 10, 255 - x], `${x},${y}`);
    }
  });

  it('beyaz zemin ve saydamlık atılır, baskın renk ana renk olur', () => {
    // Beyaz zemin üzerinde büyük lacivert alan + küçük turuncu vurgu + saydam kenar.
    const px = decodePng(
      png(40, 40, (x, y) => {
        if (x < 2) return [0, 0, 0, 0];
        if (y < 20 && x < 30) return [22, 48, 120, 255];
        if (y > 30 && x > 30) return [240, 120, 20, 255];
        return [255, 255, 255, 255];
      }),
    );
    const p = extractPalette(px);
    assert.equal(p.colors.length, 2);
    assert.equal(p.colors[0], '#163078');
    assert.equal(p.primary, '#163078');
    assert.equal(p.secondary, '#F07814');
  });

  it('açık renkli logoda ana renk beyaz yazı okunacak kadar koyulaştırılır', () => {
    const p = extractPalette(decodePng(png(10, 10, () => [120, 200, 255, 255])));
    assert.ok(readableOnWhiteText(p.primary!));
    assert.notEqual(p.primary, p.colors[0]);
    assert.equal(darkenForText('#13233F'), '#13233F');
  });

  it('siyah-beyaz logoda koyu gri önerilir, renk yoksa boş döner', () => {
    const bw = extractPalette(decodePng(png(10, 10, (x) => (x < 5 ? [30, 30, 30, 255] : [255, 255, 255, 255]))));
    assert.equal(bw.primary, '#1E1E1E');
    const empty = extractPalette(decodePng(png(4, 4, () => [255, 255, 255, 255])));
    assert.deepEqual(empty, { colors: [], primary: null, secondary: null });
  });
});
