// POST /admin/settings/confirm-code { code }: the first code from a crew member's authenticator app, which turns it on.
// Not a server action, because Better Auth replaces the session here: Next draws the page again in the same request as an
// action, still on the old cookie, which would send them to /sign-in before they had seen their recovery codes.
import { Effect } from "effect";
import { headers } from "next/headers";
import { confirmApp } from "@/lib/auth/security";
import { getAuth, requireCrew } from "@/lib/auth/server";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "@/lib/server/runtime";

export async function POST(request: Request) {
  await requireCrew();
  const body: unknown = await request.json().catch(() => null);
  const code = body && typeof body === "object" && "code" in body ? body.code : null;
  if (typeof code !== "string" || !hasDatabase()) return Response.json({ result: "failed" });
  const [auth, h] = await Promise.all([getAuth(), headers()]);
  const result = await run(
    Effect.gen(function* () {
      const { drizzle } = yield* Db;
      return yield* Effect.tryPromise(() => confirmApp(auth, drizzle, new Headers(h), code));
    }).pipe(Effect.catch((e) => Effect.logError("turning on an authenticator app failed", e).pipe(Effect.as("failed" as const)))),
  );
  return Response.json({ result });
}
