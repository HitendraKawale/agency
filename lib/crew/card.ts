// A crew member's card as a picture, for the signature on the emails they send (lib/jobs/sign.ts). Their browser draws the
// card at rest, as Settings shows it, and sends it here (app/(platform)/admin/settings/card); it is made 144 by 204 and kept
// by its SHA-256 in `card`, like an icon, so the same picture is kept once and `/cards/<hash>.png` never changes under a cache.
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { Database } from "@/lib/db/db";
import { card, crew } from "@/lib/db/schema";

/** The most a card upload may be: a 288 by 408 PNG is far under this. */
export const MAX_CARD_BYTES = 600_000;
const W = 144;
const H = 204;

export class CardUnreadable extends Error {}

/** `bytes` as the 144 by 204 PNG an email shows, or throws `CardUnreadable`. */
export async function makeCard(bytes: Uint8Array): Promise<{ hash: string; png: Buffer }> {
  if (bytes.length === 0 || bytes.length > MAX_CARD_BYTES) throw new CardUnreadable("That card picture is empty or too big.");
  try {
    const source = sharp(bytes, { limitInputPixels: 2048 * 2048, failOn: "error" });
    const meta = await source.metadata();
    if (meta.format !== "png") throw new CardUnreadable("A card picture has to be a PNG.");
    const png = await source.resize(W, H, { fit: "cover", position: "centre" }).png({ compressionLevel: 9 }).toBuffer();
    return { hash: createHash("sha256").update(png).digest("hex"), png };
  } catch (e) {
    if (e instanceof CardUnreadable) throw e;
    throw new CardUnreadable("That isn't a picture we can read.");
  }
}

/** Keep `made` as crew member `crewId`'s card. Sending the same picture again changes nothing. */
export async function keepCard(db: Database, crewId: string, made: { hash: string; png: Buffer }): Promise<void> {
  await db.insert(card).values(made).onConflictDoNothing();
  await db.update(crew).set({ card: made.hash }).where(eq(crew.id, crewId));
}
