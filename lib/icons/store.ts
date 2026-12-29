// A project's icon (table `icon`, `project.icon`): any image someone uploads or a site serves, cropped to a centred
// square and kept twice, a 128px PNG for the pages and an 80px one with its corners rounded for email, since Outlook
// ignores CSS corners. An icon is kept by the SHA-256 of its PNG, which is also its address (`/icons/<hash>.png`), so
// the same picture is kept once and nobody can list our clients by guessing addresses.
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp, { type Sharp } from "sharp";
import type { Database } from "@/lib/db/db";
import { icon, project } from "@/lib/db/schema";
import { isIco, largestIcoImage } from "./ico";

/** The most an upload or a fetched icon may be. */
export const MAX_ICON_BYTES = 1_000_000;
const SIDE = 128;
const MAIL = 80;
/** sharp refuses anything with more pixels than this, so a tiny file that claims to be huge can't eat the server's memory */
const MAX_PIXELS = 4096 * 4096;

export type MadeIcon = { hash: string; png: Buffer; mail: Buffer };

/** Why an image can't be an icon, in words a person can act on. */
export class IconUnreadable extends Error {}

const roundedCorners = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${MAIL}" height="${MAIL}"><rect width="${MAIL}" height="${MAIL}" rx="18" ry="18"/></svg>`);

const looksSvg = (bytes: Uint8Array) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(Buffer.from(bytes.subarray(0, 512)).toString("utf8"));

/** The image as sharp should read it: an ICO's largest picture, an SVG drawn large enough to stay sharp at 128px. */
async function source(bytes: Uint8Array): Promise<Sharp> {
  const options = { limitInputPixels: MAX_PIXELS, failOn: "error" as const };
  if (isIco(bytes)) {
    const inside = largestIcoImage(bytes);
    if (!inside) throw new IconUnreadable("That icon file has no picture we can read. Try a PNG.");
    return inside.kind === "png" ? sharp(inside.bytes, options) : sharp(inside.rgba, { ...options, raw: { width: inside.width, height: inside.height, channels: 4 } });
  }
  if (looksSvg(bytes)) {
    const size = await sharp(bytes, options).metadata().catch(() => null);
    const longest = Math.max(size?.width ?? 0, size?.height ?? 0) || 16;
    return sharp(bytes, { ...options, density: Math.min(2400, Math.max(72, Math.ceil((72 * SIDE * 2) / longest))) });
  }
  return sharp(bytes, { ...options, animated: false });
}

/** Turn `bytes` into an icon, or throw `IconUnreadable`. */
export async function makeIcon(bytes: Uint8Array): Promise<MadeIcon> {
  if (bytes.length === 0) throw new IconUnreadable("That file is empty.");
  if (bytes.length > MAX_ICON_BYTES) throw new IconUnreadable("That image is over 1 MB. Try a smaller one.");
  try {
    const square = await (await source(bytes)).resize(SIDE, SIDE, { fit: "cover", position: "centre" }).png({ compressionLevel: 9 }).toBuffer();
    const mail = await sharp(square)
      .resize(MAIL, MAIL)
      .composite([{ input: roundedCorners, blend: "dest-in" }])
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { hash: createHash("sha256").update(square).digest("hex"), png: square, mail };
  } catch (e) {
    if (e instanceof IconUnreadable) throw e;
    throw new IconUnreadable("That isn't an image we can read. Use a PNG, JPG, WebP, GIF or SVG.");
  }
}

type Writer = Pick<Database, "insert" | "update">;

/** Keep `made` (once, whoever keeps it first) and make it `projectId`'s icon, saying where it came from. */
export async function setIcon(db: Writer, projectId: string, made: MadeIcon, source: string) {
  await db.insert(icon).values(made).onConflictDoNothing({ target: icon.hash });
  await db.update(project).set({ icon: made.hash, iconSource: source }).where(eq(project.id, projectId));
}

/** The project goes back to the neutral tile. The image stays, since another project may use it. */
export const clearIcon = (db: Pick<Database, "update">, projectId: string) => db.update(project).set({ icon: null, iconSource: null }).where(eq(project.id, projectId));

/** Where a page finds an icon, or null for the neutral tile. */
export const iconPath = (hash: string | null) => (hash ? `/icons/${hash}.png` : null);
/** The email copy, with its corners rounded; `base` is the site (lib/auth/auth.ts `authOrigins`). */
export const mailIconUrl = (base: string, hash: string | null) => `${base}${hash ? `/icons/${hash}.mail.png` : "/email/no-icon.png"}`;
