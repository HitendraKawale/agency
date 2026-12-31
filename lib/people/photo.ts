// A photo for someone's card (table `photo`): whatever they upload, cropped to a centred square and kept twice, a 512px
// JPEG for the pages and the card, and a 96px PNG with its corners rounded for email, since Outlook ignores CSS corners.
// It is kept by the SHA-256 of the JPEG, which is also its address (`/photos/<hash>.jpg`), so the same picture is kept
// once and nobody can list people by guessing addresses. The browser shrinks a photo before sending it (`shrink` in
// components/platform/people/photo-pick.tsx), so what arrives here is small.
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { Database } from "@/lib/db/db";
import { photo } from "@/lib/db/schema";

/** The most an upload may be, after the browser has shrunk it. */
export const MAX_PHOTO_BYTES = 3_000_000;
const SIDE = 512;
const MAIL = 96;
const MAX_PIXELS = 8192 * 8192;

export type MadePhoto = { hash: string; jpg: Buffer; mail: Buffer };

/** Why an upload can't be a photo, in words a person can act on. */
export class PhotoUnreadable extends Error {}

const roundedCorners = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${MAIL}" height="${MAIL}"><rect width="${MAIL}" height="${MAIL}" rx="14" ry="14"/></svg>`);

/** Turn `bytes` into a photo, or throw `PhotoUnreadable`. A phone's photo is turned the way it was taken. */
export async function makePhoto(bytes: Uint8Array): Promise<MadePhoto> {
  if (bytes.length === 0) throw new PhotoUnreadable("That file is empty.");
  if (bytes.length > MAX_PHOTO_BYTES) throw new PhotoUnreadable("That photo is too big. Try a smaller one.");
  try {
    const jpg = await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error", animated: false })
      .rotate()
      .resize(SIDE, SIDE, { fit: "cover", position: "attention" })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
    const mail = await sharp(jpg)
      .resize(MAIL, MAIL)
      .composite([{ input: roundedCorners, blend: "dest-in" }])
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { hash: createHash("sha256").update(jpg).digest("hex"), jpg, mail };
  } catch {
    throw new PhotoUnreadable("That isn't a photo we can read. Use a JPG, PNG or WebP.");
  }
}

/** Keep `made`, once, whoever keeps it first. */
export const keepPhoto = (db: Pick<Database, "insert">, made: MadePhoto) => db.insert(photo).values(made).onConflictDoNothing({ target: photo.hash });

/** Where a page finds a photo, or null for none. */
export const photoPath = (hash: string | null | undefined) => (hash ? `/photos/${hash}.jpg` : null);
/** The email copy; `base` is the site (lib/auth/auth.ts `authOrigins`). */
export const mailPhotoUrl = (base: string, hash: string) => `${base}/photos/${hash}.mail.png`;
