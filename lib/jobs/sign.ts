// How an email is signed (lib/jobs/emails/parts.tsx, `Signature`): a crew member signs with their own crew card, as their
// badge shows it at rest, which their browser draws and keeps when they save it in Settings (lib/crew/card.ts). Until then,
// and for an email nobody in particular sends, it is Blank's black BI card.
import { eq } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { crew } from "@/lib/db/schema";
import type { Signed } from "./emails/parts";

/** The address of a crew card's picture, or Blank's own when there is none yet. */
export const cardUrl = (base: string, hash: string | null | undefined) => `${base}${hash ? `/cards/${hash}.png` : "/email/card-blank.png"}`;

/** What they do, as their pass says it, then where. */
export const roleOf = (title: string | null | undefined) => (title?.trim() ? `${title.trim()}, Blank` : "Blank");

export const blankSign = (base: string, note: string): Signed => ({ card: cardUrl(base, null), name: "Blank", role: "blankinterfaces.com", note });

/** Crew member `id`'s signature with `note` under it, or Blank's when they aren't found. */
export async function signOf(db: Database, base: string, id: string | null | undefined, note: string): Promise<Signed> {
  const [c] = id ? await db.select({ name: crew.name, title: crew.title, card: crew.card }).from(crew).where(eq(crew.id, id)) : [];
  return c ? { card: cardUrl(base, c.card), name: c.name, role: roleOf(c.title), note } : blankSign(base, note);
}

/** The note under a person's signature. */
export const REPLY_TO_ME = "Reply to this email and it comes straight to me.";
