// GET /email/art/<done>-<lit>.png: the right-hand panel of an email's card (lib/jobs/emails/parts.tsx, `Card`), cut from the
// proposal cover's gradient. The first <done>% of its width is grey (what has happened), the next <lit>% keeps its colour (the
// part the email is about), and the rest is nearly black (what is still to come), so only the focus carries heat. Whole
// percentages only, so there are few enough pictures to keep: the same address is always the same picture, a year, immutable.
import path from "node:path";
import sharp from "sharp";

const SPLIT = /^(\d{1,3})-(\d{1,3})\.png$/;
/** 184 by 328 in the email, drawn at twice that */
const W = 368;
const H = 656;
const cover = path.join(process.cwd(), "lib/platform/pdf/proposal-cover.jpg");

let layers: Promise<{ lit: Buffer; done: Buffer; empty: Buffer }> | undefined;
const made = new Map<string, Promise<Buffer>>();

/** The cover at the panel's size three times: as it is, greyed, and nearly black. */
function readLayers() {
  layers ??= (async () => {
    const base = sharp(cover).resize(W, H, { fit: "cover", position: "centre" });
    const [lit, done, empty] = await Promise.all([base.clone().png().toBuffer(), base.clone().grayscale().linear(0.42, 0).png().toBuffer(), base.clone().grayscale().linear(0.12, 0).png().toBuffer()]);
    return { lit, done, empty };
  })();
  return layers;
}

async function draw(done: number, lit: number): Promise<Buffer> {
  const parts = await readLayers();
  const cuts = [Math.round((done / 100) * W), Math.round(((done + lit) / 100) * W), W];
  const pieces: { input: Buffer; left: number; top: number }[] = [];
  let x = 0;
  for (const [i, layer] of [parts.done, parts.lit, parts.empty].entries()) {
    const width = (cuts[i] ?? W) - x;
    if (width > 0) pieces.push({ input: await sharp(layer).extract({ left: x, top: 0, width, height: H }).toBuffer(), left: x, top: 0 });
    x += Math.max(0, width);
  }
  return sharp({ create: { width: W, height: H, channels: 3, background: "#000000" } }).composite(pieces).png({ compressionLevel: 9 }).toBuffer();
}

export async function GET(_request: Request, { params }: { params: Promise<{ split: string }> }) {
  const said = SPLIT.exec((await params).split);
  const done = Number(said?.[1]);
  const lit = Number(said?.[2]);
  if (!said || done + lit > 100) return new Response("not found", { status: 404 });
  const key = `${done}-${lit}`;
  let png = made.get(key);
  if (!png) {
    png = draw(done, lit);
    png.catch(() => made.delete(key));
    made.set(key, png);
  }
  return new Response(new Uint8Array(await png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" } });
}
