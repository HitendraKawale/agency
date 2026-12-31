import { currentViewer } from "@/lib/auth/server";
import { cardOf } from "@/lib/server/card";
import { meFor } from "@/lib/server/me";

// GET /sign-in/card: who has just signed in here, for what comes after "You're in" (arrival.tsx). The crew get their own
// card for the badge (`card`); a client or referrer gets their card as it is so far (`me`), which says whether this is their
// first visit. Nulls for nobody, and `me` null without a database.
export async function GET() {
  const me = await currentViewer();
  const body = me?.kind === "crew" ? { card: await cardOf(me), me: null } : { card: null, me: me ? await meFor(me) : null };
  return Response.json(body, { headers: { "cache-control": "private, no-store" } });
}
