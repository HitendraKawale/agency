// GET /icons/<hash>.png and /icons/<hash>.mail.png: a project's icon (lib/icons/store.ts), the page copy or the email copy
// with rounded corners. The address is the image's own hash, so it never changes under a cache: a year, immutable. No
// sign-in, since emails load it; nobody can list our clients by guessing a 64 character hash.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { icon } from "@/lib/db/schema";
import { hasDatabase, run } from "@/lib/server/runtime";

const FILE = /^([0-9a-f]{64})(\.mail)?\.png$/;

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const said = FILE.exec((await params).file);
  if (!said?.[1] || !hasDatabase()) return new Response("not found", { status: 404 });
  const hash = said[1];
  const mail = Boolean(said[2]);
  const row = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      const [found] = yield* use((db) => db.select({ png: icon.png, mail: icon.mail }).from(icon).where(eq(icon.hash, hash)));
      return found ?? null;
    }).pipe(Effect.catchTag("DbError", () => Effect.succeed(null))),
  );
  if (!row) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(mail ? row.mail : row.png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
