// GET /admin/broadcasts/<id>/preview: the email itself, as saved, made out to the first person on its list. The editor and the
// sent page show it in a frame that can run nothing.
import { Effect } from "effect";
import { render } from "react-email";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { currentCrew } from "@/lib/auth/server";
import { peopleIn } from "@/lib/broadcasts/audience";
import { may } from "@/lib/crew/access";
import Broadcast from "@/lib/jobs/emails/broadcast";
import { blankSign, REPLY_TO_ME, signOf } from "@/lib/jobs/sign";
import { hasDatabase, run } from "@/lib/server/runtime";
import { broadcastData } from "@/lib/server/outreach";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentCrew();
  const b = me && may(me, "clients") ? await broadcastData((await params).id) : null;
  if (!me || !b) return new Response("not found", { status: 404 });
  const [first] = peopleIn(b.audience, b.lists).people;
  const reader = b.recipients[0]?.name ?? first?.name ?? me.name;
  const base = authOrigins().baseURL;
  // signed as whoever is looking: the one who sends it signs it
  const sign = hasDatabase()
    ? await run(
        Effect.gen(function* () {
          const { use } = yield* Db;
          return yield* use((db) => signOf(db, base, me.id, REPLY_TO_ME));
        }).pipe(Effect.catchTag("DbError", () => Effect.succeed(blankSign(base, REPLY_TO_ME)))),
      )
    : blankSign(base, REPLY_TO_ME);
  const html = await render(Broadcast({ base, body: b.body, reader, sign, as: b.audience === "referrers" ? "referrer" : (first?.as ?? "client"), address: b.address, unsubscribeUrl: "#" }));
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https: http:; frame-ancestors 'self'" } });
}
