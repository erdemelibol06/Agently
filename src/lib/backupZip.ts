/**
 * ZIP yedek biçimi (saf mantık, fflate). Büyük yedekler tek bir metne (base64) çevrilmez:
 * görseller dosya dosya, parça parça yazılır ve okunur; böylece yüzlerce MB'lık yedekte
 * iPhone'un metin uzunluğu sınırına ("String length exceeds limit") takılmaz ve bellek şişmez.
 *
 * İçerik: agently-yedek.json (veri tabanı) + media/<dosya adı> (görseller, sıkıştırmadan).
 */
import { deflateSync, strFromU8, strToU8, Unzip, UnzipInflate } from 'fflate';

export const ZIP_JSON = 'agently-yedek.json';
const MEDIA_PREFIX = 'media/';
export const READ_CHUNK = 1 << 20;

export function isZip(head: Uint8Array): boolean {
  return head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
}

export interface MediaSource {
  name: string;
  read: () => Promise<Uint8Array>;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const MAX_ZIP = 0xffffffff;

interface Entry {
  name: Uint8Array;
  crc: number;
  csize: number;
  size: number;
  method: number;
  offset: number;
}

/** Dosya kaydı başlığı (yerel ya da merkezi dizin); boyutlar ve CRC baştan yazılır (veri tanımlayıcı yok). */
function header(e: Entry, central: boolean, time: number, date: number): Uint8Array {
  const h = new Uint8Array((central ? 46 : 30) + e.name.length);
  const v = new DataView(h.buffer);
  let o = 0;
  v.setUint32(o, central ? 0x02014b50 : 0x04034b50, true), (o += 4);
  if (central) v.setUint16(o, 20, true), (o += 2); // oluşturan sürüm
  v.setUint16(o, 20, true), (o += 2); // gereken sürüm
  v.setUint16(o, 0x0800, true), (o += 2); // UTF-8 adlar
  v.setUint16(o, e.method, true), (o += 2);
  v.setUint16(o, time, true), (o += 2);
  v.setUint16(o, date, true), (o += 2);
  v.setUint32(o, e.crc, true), (o += 4);
  v.setUint32(o, e.csize, true), (o += 4);
  v.setUint32(o, e.size, true), (o += 4);
  v.setUint16(o, e.name.length, true), (o += 2);
  v.setUint16(o, 0, true), (o += 2); // ek alan
  if (central) {
    v.setUint16(o, 0, true), (o += 2); // yorum
    v.setUint16(o, 0, true), (o += 2); // disk
    v.setUint16(o, 0, true), (o += 2); // iç öznitelik
    v.setUint32(o, 0, true), (o += 4); // dış öznitelik
    v.setUint32(o, e.offset, true), (o += 4);
  }
  h.set(e.name, o);
  return h;
}

/** Yedeği ZIP olarak yazar; `write` her parçayı dosyaya ekler. Yazılan görsel sayısını döndürür. */
export async function writeBackupZip(
  json: string,
  media: MediaSource[],
  write: (chunk: Uint8Array) => Promise<void>,
  onProgress?: (done: number, total: number) => void,
  now = new Date(),
): Promise<number> {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const entries: Entry[] = [];
  let offset = 0;
  const add = async (name: string, data: Uint8Array, compress: boolean) => {
    const body = compress ? deflateSync(data, { level: 6 }) : data;
    const e: Entry = { name: strToU8(name), crc: crc32(data), csize: body.length, size: data.length, method: compress ? 8 : 0, offset };
    const h = header(e, false, time, date);
    if (offset + h.length + body.length > MAX_ZIP) throw new Error('Yedek 4 GB sınırını aşıyor; görselsiz yedek alın.');
    await write(h);
    await write(body);
    offset += h.length + body.length;
    entries.push(e);
  };

  await add(ZIP_JSON, strToU8(json), true);
  let written = 0;
  for (let i = 0; i < media.length; i++) {
    onProgress?.(i, media.length);
    let bytes: Uint8Array;
    try {
      bytes = await media[i].read();
    } catch {
      continue; // Okunamayan dosya atlanır.
    }
    await add(MEDIA_PREFIX + media[i].name, bytes, false);
    written++;
  }

  const cdStart = offset;
  let cdSize = 0;
  for (const e of entries) {
    const h = header(e, true, time, date);
    await write(h);
    cdSize += h.length;
  }
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, entries.length, true);
  v.setUint16(10, entries.length, true);
  v.setUint32(12, cdSize, true);
  v.setUint32(16, cdStart, true);
  await write(end);
  return written;
}

export interface ZipReadResult {
  json: string | null;
  mediaNames: string[];
}

/**
 * ZIP yedeği parça parça okur. `wantMedia` kapalıyken görseller atlanır (yalnızca adları sayılır);
 * açıkken her görsel tamamlandığında `onMedia` çağrılır.
 */
export async function readBackupZip(
  read: (length: number) => Promise<Uint8Array>,
  opts: { wantMedia: boolean; onMedia?: (name: string, bytes: Uint8Array) => Promise<void> },
): Promise<ZipReadResult> {
  let json: string | null = null;
  const mediaNames: string[] = [];
  const done: { name: string; bytes: Uint8Array }[] = [];
  let failure: Error | null = null;

  const unzip = new Unzip((file) => {
    const isJson = file.name === ZIP_JSON;
    const isMedia = file.name.startsWith(MEDIA_PREFIX) && file.name.length > MEDIA_PREFIX.length;
    if (isMedia) mediaNames.push(file.name.slice(MEDIA_PREFIX.length));
    if (!isJson && !(isMedia && opts.wantMedia)) return;
    const parts: Uint8Array[] = [];
    file.ondata = (err, data, final) => {
      if (err) {
        failure = err;
        return;
      }
      parts.push(data);
      if (!final) return;
      const bytes = concat(parts);
      if (isJson) json = strFromU8(bytes);
      else done.push({ name: file.name.slice(MEDIA_PREFIX.length), bytes });
    };
    file.start();
  });
  unzip.register(UnzipInflate);

  const drain = async () => {
    if (failure) throw failure;
    while (done.length) {
      const m = done.shift()!;
      await opts.onMedia?.(m.name, m.bytes);
    }
  };

  for (;;) {
    const chunk = await read(READ_CHUNK);
    if (chunk.length === 0) break;
    unzip.push(chunk, false);
    await drain();
  }
  unzip.push(new Uint8Array(0), true);
  await drain();
  return { json, mediaNames };
}

function concat(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
