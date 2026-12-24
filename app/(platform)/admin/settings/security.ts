"use server";

// How the signed-in crew member signs in: linking GitHub, and the authenticator app. Better Auth's own endpoints for these
// are shut to browsers (disabledPaths in lib/auth/auth.ts), so this is the only way to them, with
// confirm-code/route.ts for the first code.
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { Auth } from "@/lib/auth/auth";
import { removePasskey, startApp, stopApp, type CodeResult } from "@/lib/auth/security";
import { getAuth, githubApp, requireCrew } from "@/lib/auth/server";
import { Db, type Database } from "@/lib/db/db";
import { authAccount } from "@/lib/db/schema";
import { hasDatabase, run } from "@/lib/server/runtime";

/** Do `f` as the crew member asking, or answer `otherwise` when there is no database or it broke. */
async function asMe<A, B>(otherwise: B, f: (auth: Auth, db: Database, h: Headers) => Promise<A>): Promise<A | B> {
  await requireCrew();
  if (!hasDatabase()) return otherwise;
  const [auth, h] = await Promise.all([getAuth(), headers()]);
  return run(
    Effect.gen(function* () {
      const { drizzle } = yield* Db;
      return yield* Effect.tryPromise(() => f(auth, drizzle, new Headers(h)));
    }).pipe(Effect.catch((e) => Effect.logError("changing how someone signs in failed", e).pipe(Effect.as(otherwise)))),
  );
}

/** Where to send the browser to link GitHub; null when that isn't set up. */
export async function linkGithubAction(): Promise<string | null> {
  if (!githubApp()) return null;
  return asMe(null, async (auth, _, h) => {
    const { url } = await auth.api.linkSocialAccount({ body: { provider: "github", callbackURL: "/admin/settings?github=linked", errorCallbackURL: "/admin/settings?github=failed" }, headers: h });
    return url ?? null;
  });
}

export async function unlinkGithubAction(): Promise<boolean> {
  const done = await asMe(false, async (auth, db, h) => {
    const session = await auth.api.getSession({ headers: h });
    if (!session) return false;
    await db.delete(authAccount).where(and(eq(authAccount.userId, session.user.id), eq(authAccount.providerId, "github")));
    return true;
  });
  revalidatePath("/admin/settings");
  return done;
}

export const startAppAction = async () => asMe(null, (auth, _, h) => startApp(auth, h));

export async function stopAppAction(code: unknown): Promise<CodeResult> {
  const result = typeof code === "string" ? await asMe("failed" as const, (auth, db, h) => stopApp(auth, db, h, code)) : "failed";
  if (result === "ok") revalidatePath("/admin/settings");
  return result;
}

export async function removePasskeyAction(id: unknown): Promise<boolean> {
  const done = typeof id === "string" && (await asMe(false, (auth, db, h) => removePasskey(auth, db, h, id)));
  if (done) revalidatePath("/admin/settings");
  return done;
}
