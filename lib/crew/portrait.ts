// Someone's picture on /people and in projects (table `portrait`): whatever they upload, cropped to the page's 596 by 684
// around the face and made black and white. It is kept by the SHA-256 of the WebP, which is also its address, so the same
// picture is kept once and an address never changes under a cache. The browser shrinks a photo before sending it
// (components/platform/people/shrink.ts).
import { createHash } from "node:crypto";
import sharp from "sharp";
import { MAX_PHOTO_BYTES, PhotoUnreadable } from "@/lib/people/photo";

export const PORTRAIT = { width: 596, height: 684 } as const;

/** Turn `bytes` into a portrait, or throw `PhotoUnreadable`. A phone's photo is turned the way it was taken. */
export async function makePortrait(bytes: Uint8Array): Promise<{ hash: string; webp: Buffer }> {
  if (bytes.length === 0) throw new PhotoUnreadable("That file is empty.");
  if (bytes.length > MAX_PHOTO_BYTES) throw new PhotoUnreadable("That photo is too big. Try a smaller one.");
  try {
    const webp = await sharp(bytes, { limitInputPixels: 8192 * 8192, failOn: "error", animated: false })
      .rotate()
      .resize(PORTRAIT.width, PORTRAIT.height, { fit: "cover", position: "attention" })
      .flatten({ background: "#000" })
      .grayscale()
      .webp({ quality: 82 })
      .toBuffer();
    return { hash: createHash("sha256").update(webp).digest("hex"), webp };
  } catch {
    throw new PhotoUnreadable("That isn't a photo we can read. Use a JPG, PNG or WebP.");
  }
}
