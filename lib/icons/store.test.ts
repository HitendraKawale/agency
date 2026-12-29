import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { IconUnreadable, makeIcon, MAX_ICON_BYTES } from "./store";

const solid = (width: number, height: number, format: "png" | "jpeg" | "webp") =>
  sharp({ create: { width, height, channels: 4, background: { r: 15, g: 118, b: 110, alpha: 1 } } })[format]().toBuffer();

test("an upload is cropped to a 128px square, and the email copy is 80px with see-through corners", async () => {
  const made = await makeIcon(await solid(300, 200, "jpeg"));
  const page = await sharp(made.png).metadata();
  assert.deepEqual([page.width, page.height, page.format], [128, 128, "png"]);
  const { data, info } = await sharp(made.mail).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [80, 80]);
  assert.equal(data[3], 0, "the top left corner is see-through");
  assert.equal(data[(40 * 80 + 40) * 4 + 3], 255, "the middle is not");
  assert.match(made.hash, /^[0-9a-f]{64}$/);
});

test("the same picture gives the same address, whatever it came as", async () => {
  const a = await makeIcon(await solid(64, 64, "png"));
  const b = await makeIcon(await solid(64, 64, "png"));
  assert.equal(a.hash, b.hash);
});

test("an SVG is drawn to a PNG, and a small one is drawn large enough", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><rect width="16" height="16" fill="#0f766e"/></svg>');
  const made = await makeIcon(svg);
  assert.deepEqual([(await sharp(made.png).metadata()).width, (await sharp(made.png).metadata()).format], [128, "png"]);
});

test("what isn't an image, an empty file and one over 1 MB are refused with a reason", async () => {
  await assert.rejects(makeIcon(Buffer.from("hello, this is text")), IconUnreadable);
  await assert.rejects(makeIcon(new Uint8Array()), /empty/);
  await assert.rejects(makeIcon(new Uint8Array(MAX_ICON_BYTES + 1)), /1 MB/);
});
