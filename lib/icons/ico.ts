// The largest picture in a .ico file, which sharp can't read: either a PNG kept whole inside it, or a 24 or 32 bit
// bitmap turned into RGBA pixels. Older palette bitmaps (1, 4 and 8 bit) give null, and the fetch tries the next icon.
// Pure (ico.test.ts).

export type IcoImage = { kind: "png"; bytes: Uint8Array } | { kind: "raw"; width: number; height: number; rgba: Uint8Array };

const PNG = [0x89, 0x50, 0x4e, 0x47];

export const isIco = (b: Uint8Array) => b.length >= 6 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0;

export function largestIcoImage(file: Uint8Array): IcoImage | null {
  if (!isIco(file)) return null;
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const count = view.getUint16(4, true);
  type Entry = { width: number; bpp: number; size: number; offset: number };
  const entries: Entry[] = [];
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 16;
    if (at + 16 > file.length) break;
    const size = view.getUint32(at + 8, true);
    const offset = view.getUint32(at + 12, true);
    if (offset + size > file.length || size === 0) continue;
    entries.push({ width: file[at] || 256, bpp: view.getUint16(at + 6, true), size, offset });
  }
  entries.sort((a, b) => b.width - a.width || b.bpp - a.bpp);
  for (const e of entries) {
    const data = file.subarray(e.offset, e.offset + e.size);
    if (PNG.every((byte, i) => data[i] === byte)) return { kind: "png", bytes: data };
    const raw = bitmap(data);
    if (raw) return raw;
  }
  return null;
}

/** A BITMAPINFOHEADER bitmap as stored in an icon: rows bottom up, its height doubled for the transparency mask after it. */
function bitmap(data: Uint8Array): IcoImage | null {
  if (data.length < 40) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const headerSize = view.getUint32(0, true);
  const width = view.getInt32(4, true);
  const height = Math.abs(view.getInt32(8, true)) / 2;
  const bpp = view.getUint16(14, true);
  const compression = view.getUint32(16, true);
  if (headerSize < 40 || width <= 0 || width > 512 || height <= 0 || height > 512 || compression !== 0 || (bpp !== 32 && bpp !== 24)) return null;
  const stride = Math.ceil((width * bpp) / 32) * 4;
  const maskStride = Math.ceil(width / 32) * 4;
  const pixels = headerSize;
  const mask = pixels + stride * height;
  if (mask + maskStride * height > data.length && bpp === 24) return null;
  if (pixels + stride * height > data.length) return null;
  const rgba = new Uint8Array(width * height * 4);
  let anyAlpha = false;
  for (let y = 0; y < height; y++) {
    const row = pixels + (height - 1 - y) * stride;
    for (let x = 0; x < width; x++) {
      const src = row + x * (bpp / 8);
      const dst = (y * width + x) * 4;
      rgba[dst] = data[src + 2] ?? 0;
      rgba[dst + 1] = data[src + 1] ?? 0;
      rgba[dst + 2] = data[src] ?? 0;
      rgba[dst + 3] = bpp === 32 ? (data[src + 3] ?? 0) : 255;
      if (bpp === 32 && rgba[dst + 3]) anyAlpha = true;
    }
  }
  // a 32 bit bitmap with no alpha at all, and every 24 bit one, says what is see-through in the mask
  if (bpp === 24 || !anyAlpha) {
    for (let y = 0; y < height; y++) {
      const row = mask + (height - 1 - y) * maskStride;
      for (let x = 0; x < width; x++) {
        const bit = row + (x >> 3) < data.length ? ((data[row + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1 : 0;
        rgba[(y * width + x) * 4 + 3] = bit ? 0 : 255;
      }
    }
  }
  return { kind: "raw", width, height, rgba };
}
