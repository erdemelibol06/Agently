/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crc32, isZip, readBackupZip, writeBackupZip } from '../src/lib/backupZip';
import { unzipSync } from 'fflate';
import { crc32 as fcrc } from 'node:zlib';

const reader = (buf: Uint8Array) => {
  let o = 0;
  return async (n: number) => {
    const c = buf.subarray(o, Math.min(buf.length, o + n));
    o += c.length;
    return c;
  };
};

async function build(json: string, files: Record<string, Uint8Array>, broken: string[] = []) {
  const chunks: Uint8Array[] = [];
  const media = Object.entries(files).map(([name, b]) => ({ name, read: async () => b }));
  for (const name of broken) media.push({ name, read: async () => { throw new Error('okunamadı'); } });
  const n = await writeBackupZip(json, media, async (c) => { chunks.push(c.slice()); });
  return { n, buf: Buffer.concat(chunks) };
}

describe('ZIP yedek', () => {
  it('yazılan yedek geri okunur; görseller parça parça gelir', async () => {
    const big = new Uint8Array(3_500_000).map((_, i) => i % 251);
    const json = JSON.stringify({ app: 'agently-yedek', format: 2, tables: { posts: [{ id: 1, name: 'Çağrı ğüşiöç' }] } });
    const { n, buf } = await build(json, { 'a.jpg': big, 'b.png': new Uint8Array([1, 2, 3]) }, ['c.jpg']);
    assert.equal(n, 2);
    assert.equal(isZip(buf), true);

    const quick = await readBackupZip(reader(buf), { wantMedia: false });
    assert.equal(quick.json, json);
    assert.deepEqual(quick.mediaNames, ['a.jpg', 'b.png']);

    const got: Record<string, Uint8Array> = {};
    const full = await readBackupZip(reader(buf), { wantMedia: true, onMedia: async (name, b) => { got[name] = b; } });
    assert.equal(full.json, json);
    assert.equal(got['a.jpg'].length, big.length);
    assert.deepEqual(got['a.jpg'].subarray(1_000_000, 1_000_010), big.subarray(1_000_000, 1_000_010));
    assert.deepEqual([...got['b.png']], [1, 2, 3]);
  });

  it('görselin içinde ZIP imzası geçse de bozulmaz; standart ZIP araçları da açar', async () => {
    const b = new Uint8Array(400_000).map((_, i) => (i * 7) % 256);
    for (let k = 0; k < 40; k++) b.set([0x50, 0x4b, 0x07, 0x08, 0x50, 0x4b, 0x03, 0x04, 0x50, 0x4b, 0x01, 0x02], k * 9000 + 13);
    const { buf } = await build('{"x":1}', { 'x.jpg': b, 'y.jpg': b.subarray(0, 999) });
    const got: Record<string, Uint8Array> = {};
    await readBackupZip(reader(buf), { wantMedia: true, onMedia: async (n, d) => { got[n] = d; } });
    assert.deepEqual(Buffer.from(got['x.jpg']), Buffer.from(b));
    assert.equal(got['y.jpg'].length, 999);
    const all = unzipSync(new Uint8Array(buf));
    assert.deepEqual(Object.keys(all).sort(), ['agently-yedek.json', 'media/x.jpg', 'media/y.jpg']);
    assert.equal(crc32(b), fcrc(b) >>> 0);
  });

  it('ZIP olmayan dosya tanınır', () => {
    assert.equal(isZip(new TextEncoder().encode('{"app":1}')), false);
  });
});
