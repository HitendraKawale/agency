// A referrer's link, /r/<id>: it leaves their id in a cookie and goes to /contact. A request sent from that browser within
// 90 days is theirs, unless it comes from someone we already work with or from the referrer.
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { client, referrer } from "@/lib/db/schema";
import type { Tx } from "@/lib/requests/save";

export const REFERRER_COOKIE = "blank-ref";
export const REFERRER_DAYS = 90;
/** What a link's id can look like; anything else isn't looked up. */
export const REFERRER_ID = /^[a-z0-9-]{1,64}$/;

/** Who brought a request from `email`, by the id in its cookie; null when nobody did. */
export async function broughtBy(tx: Tx, id: string | null | undefined, email: string): Promise<{ id: string; name: string } | null> {
  if (!id || !REFERRER_ID.test(id)) return null;
  const mine = sql`lower(${client.contactEmail}) = lower(${email})`;
  const [known] = await tx.select({ id: client.id }).from(client).where(mine).limit(1);
  if (known) return null;
  const [r] = await tx
    .select({ id: referrer.id, name: referrer.name })
    .from(referrer)
    .where(and(eq(referrer.id, id), isNull(referrer.endedAt), or(isNull(referrer.email), sql`lower(${referrer.email}) <> lower(${email})`)))
    // held until the request is filed, so a delete can't slip in between
    .for("key share");
  return r ?? null;
}
