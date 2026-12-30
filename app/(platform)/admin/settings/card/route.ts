// POST /admin/settings/card: the signed-in crew member's card at rest, as a PNG their browser drew from what Settings shows
// (components/platform/settings/profile.tsx), kept for the signature on the emails they send (lib/crew/card.ts). Only their own.
import { Effect } from "effect";
import { requireCrew } from "@/lib/auth/server";
import { CardUnreadable, keepCard, makeCard, MAX_CARD_BYTES } from "@/lib/crew/card";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "@/lib/server/runtime";

export async function POST(request: Request) {
  const me = await requireCrew();
  if (!hasDatabase()) return Response.json({ kept: false });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_CARD_BYTES) return Response.json({ kept: false }, { status: 413 });
  const made = await makeCard(bytes).catch((e: unknown) => (e instanceof CardUnreadable ? null : Promise.reject(e)));
  if (!made) return Response.json({ kept: false }, { status: 400 });
  const kept = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      yield* use((db) => keepCard(db, me.id, made));
      return true;
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("keeping a crew card failed", e.cause).pipe(Effect.as(false)))),
  );
  return Response.json({ kept });
}
