// Adding a passkey, from Settings. POST { code? } answers with what the browser needs to make one, or why not; PUT { response }
// keeps the one it made. A route and not a server action, because the first half sets a cookie the second half needs.
import { Effect } from "effect";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { Auth } from "@/lib/auth/auth";
import { finishPasskey, startPasskey } from "@/lib/auth/security";
import { getAuth, requireCrew } from "@/lib/auth/server";
import { Db, type Database } from "@/lib/db/db";
import { hasDatabase, run } from "@/lib/server/runtime";

async function asMe<A, B>(otherwise: B, f: (auth: Auth, db: Database, h: Headers) => Promise<A>): Promise<A | B> {
  await requireCrew();
  if (!hasDatabase()) return otherwise;
  const [auth, h] = await Promise.all([getAuth(), headers()]);
  return run(
    Effect.gen(function* () {
      const { drizzle } = yield* Db;
      return yield* Effect.tryPromise(() => f(auth, drizzle, new Headers(h)));
    }).pipe(Effect.catch((e) => Effect.logError("adding a passkey failed", e).pipe(Effect.as(otherwise)))),
  );
}
const field = async (request: Request, name: string): Promise<unknown> => {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>)[name] : undefined;
};

export async function POST(request: Request) {
  const code = await field(request, "code");
  return Response.json(await asMe({ problem: "failed" as const }, (auth, db, h) => startPasskey(auth, db, h, typeof code === "string" ? code : null)));
}

export async function PUT(request: Request) {
  const response = await field(request, "response");
  const added = await asMe(false, (auth, db, h) => finishPasskey(auth, db, h, response));
  if (added) revalidatePath("/admin/settings");
  return Response.json({ added });
}
