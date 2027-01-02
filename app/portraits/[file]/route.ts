// GET /portraits/<hash>.webp: a crew member's picture (lib/crew/portrait.ts). The address is the picture's own hash, so the
// answer is made once and kept like a static page, and /people doesn't wake the database for it. No sign-in: the site shows
// them, and nobody can find one that isn't shown without its 64 character hash.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { portrait } from "@/lib/db/schema";
import { hasDatabase, run } from "@/lib/server/runtime";

export const dynamic = "force-static";
/** made the first time each is asked for */
export const generateStaticParams = () => [];

const FILE = /^([0-9a-f]{64})\.webp$/;

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const hash = FILE.exec((await params).file)?.[1];
  if (!hash || !hasDatabase()) return new Response("not found", { status: 404 });
  // a database that can't answer throws, so "not found" is never kept for a picture that is there
  const webp = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      const [found] = yield* use((db) => db.select({ webp: portrait.webp }).from(portrait).where(eq(portrait.hash, hash)));
      return found?.webp ?? null;
    }),
  );
  if (!webp) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(webp), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}
