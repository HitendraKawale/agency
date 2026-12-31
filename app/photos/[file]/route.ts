// GET /photos/<hash>.jpg and /photos/<hash>.mail.png: the photo on someone's card (lib/people/photo.ts), the page copy or
// the email copy with rounded corners. The address is the image's own hash, so it never changes under a cache: a year,
// immutable. No sign-in, since emails load it; nobody can find a photo without its 64 character hash.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { photo } from "@/lib/db/schema";
import { hasDatabase, run } from "@/lib/server/runtime";

const FILE = /^([0-9a-f]{64})(?:\.jpg|(\.mail\.png))$/;

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const said = FILE.exec((await params).file);
  if (!said?.[1] || !hasDatabase()) return new Response("not found", { status: 404 });
  const hash = said[1];
  const mail = Boolean(said[2]);
  const row = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      const [found] = yield* use((db) => db.select({ jpg: photo.jpg, mail: photo.mail }).from(photo).where(eq(photo.hash, hash)));
      return found ?? null;
    }).pipe(Effect.catchTag("DbError", () => Effect.succeed(null))),
  );
  if (!row) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(mail ? row.mail : row.jpg), {
    headers: { "content-type": mail ? "image/png" : "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
