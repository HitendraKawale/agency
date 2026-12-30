// GET /cards/<hash>.png: a crew member's card as their emails sign with it (lib/crew/card.ts). The address is the picture's own
// hash, so it never changes under a cache: a year, immutable. No sign-in, since emails load it.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { card } from "@/lib/db/schema";
import { hasDatabase, run } from "@/lib/server/runtime";

const FILE = /^([0-9a-f]{64})\.png$/;

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const hash = FILE.exec((await params).file)?.[1];
  if (!hash || !hasDatabase()) return new Response("not found", { status: 404 });
  const png = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      const [found] = yield* use((db) => db.select({ png: card.png }).from(card).where(eq(card.hash, hash)));
      return found?.png ?? null;
    }).pipe(Effect.catchTag("DbError", () => Effect.succeed(null))),
  );
  if (!png) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}
