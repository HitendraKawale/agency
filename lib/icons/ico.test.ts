import assert from "node:assert/strict";
import { test } from "node:test";
import { isIco, largestIcoImage } from "./ico";

/** An .ico holding `images`, each with the width its directory entry claims. */
function ico(images: { width: number; bpp: number; data: Uint8Array }[]): Uint8Array {
  const header = new Uint8Array(6 + images.length * 16);
  const view = new DataView(header.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, images.length, true);
  let offset = header.length;
  images.forEach((img, i) => {
    const at = 6 + i * 16;
    header[at] = img.width === 256 ? 0 : img.width;
    header[at + 1] = header[at]!;
    view.setUint16(at + 6, img.bpp, true);
    view.setUint32(at + 8, img.data.length, true);
    view.setUint32(at + 12, offset, true);
    offset += img.data.length;
  });
  const out = new Uint8Array(offset);
  out.set(header);
  let at = header.length;
  for (const img of images) {
    out.set(img.data, at);
    at += img.data.length;
  }
  return out;
}

/** A 2 by 2 bitmap as an icon stores it: bottom row first, BGRA, then a mask. */
function bmp32(pixels: [number, number, number, number][]): Uint8Array {
  const data = new Uint8Array(40 + 2 * 2 * 4 + 2 * 4);
  const view = new DataView(data.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, 2, true);
  view.setInt32(8, 4, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, 32, true);
  // rows bottom up: pixels are given top row first
  const order = [2, 3, 0, 1];
  order.forEach((p, i) => {
    const [r, g, b, a] = pixels[p]!;
    data.set([b, g, r, a], 40 + i * 4);
  });
  return data;
}

test("it knows an ico by its first bytes", () => {
  assert.equal(isIco(new Uint8Array([0, 0, 1, 0, 1, 0])), true);
  assert.equal(isIco(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])), false);
});

test("the largest entry wins, and a PNG inside comes out whole", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const small = bmp32([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [0, 0, 0, 0]]);
  const got = largestIcoImage(ico([{ width: 16, bpp: 32, data: small }, { width: 64, bpp: 32, data: png }]));
  assert.equal(got?.kind, "png");
  assert.deepEqual(got?.kind === "png" && [...got.bytes], [...png]);
});

test("a 32 bit bitmap becomes RGBA, top row first", () => {
  const got = largestIcoImage(ico([{ width: 2, bpp: 32, data: bmp32([[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 128], [0, 0, 0, 0]]) }]));
  assert.equal(got?.kind, "raw");
  if (got?.kind !== "raw") return;
  assert.deepEqual([got.width, got.height], [2, 2]);
  assert.deepEqual([...got.rgba], [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 128, 0, 0, 0, 0]);
});

test("what it can't read is null, not a crash", () => {
  assert.equal(largestIcoImage(new Uint8Array([1, 2, 3])), null);
  assert.equal(largestIcoImage(ico([{ width: 16, bpp: 8, data: new Uint8Array(60) }])), null);
  assert.equal(largestIcoImage(new Uint8Array([0, 0, 1, 0, 9, 0])), null);
});
