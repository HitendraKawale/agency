import { currentCrew } from "@/lib/auth/server";
import { cardOf } from "@/lib/server/card";

// GET /sign-in/card: the card of whoever has just signed in here, for the badge beside "You're in" (arrival.tsx). Null for a
// client, who has none, and for nobody.
export async function GET() {
  const me = await currentCrew();
  return Response.json({ card: me && (await cardOf(me)) }, { headers: { "cache-control": "private, no-store" } });
}
