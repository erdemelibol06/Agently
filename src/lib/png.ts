import { unzlibSync } from 'fflate';

/**
 * Küçük PNG çözücü (saf JS): 8 bit, taramasız (non-interlaced) RGB / RGBA / gri / gri+alfa / paletli görseller.
 * Logodan renk çıkarmak için logo önce küçültülür (ör. 48 piksel), sonra burada piksellere ayrılır.
 */
export interface Pixels {
  width: number;
  height: number;
  /** RGBA, satır satır. */
  data: Uint8Array;
}

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

function u32(b: Uint8Array, i: number): number {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

export function decodePng(bytes: Uint8Array): Pixels {
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIG[i]) throw new Error('PNG değil');
  let pos = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  while (pos + 8 <= bytes.length) {
    const len = u32(bytes, pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = u32(data, 0);
      height = u32(data, 4);
      depth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || interlace !== 0) throw new Error('Desteklenmeyen PNG');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType as 0 | 2 | 3 | 4 | 6];
  if (!channels) throw new Error('Desteklenmeyen PNG');
  const total = idat.reduce((n, c) => n + c.length, 0);
  const joined = new Uint8Array(total);
  let off = 0;
  for (const c of idat) {
    joined.set(c, off);
    off += c.length;
  }
  const raw = unzlibSync(joined);
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[x] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const s = x * channels;
      if (colorType === 6) out.set([line[s], line[s + 1], line[s + 2], line[s + 3]], o);
      else if (colorType === 2) out.set([line[s], line[s + 1], line[s + 2], 255], o);
      else if (colorType === 0) out.set([line[s], line[s], line[s], 255], o);
      else if (colorType === 4) out.set([line[s], line[s], line[s], line[s + 1]], o);
      else {
        const i = line[s];
        const pl = palette ?? new Uint8Array(0);
        out.set([pl[i * 3] ?? 0, pl[i * 3 + 1] ?? 0, pl[i * 3 + 2] ?? 0, trns && i < trns.length ? trns[i] : 255], o);
      }
    }
    prev = line;
  }
  return { width, height, data: out };
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
