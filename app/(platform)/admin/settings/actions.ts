"use server";

// The crew's side of an invite: make one, or stop one. Each checks who is asking, like every /admin write.
import { Effect } from "effect";
import { revalidatePath } from "next/cache";
import { requireCrew } from "@/lib/auth/server";
import { createInvite, revokeInvite } from "@/lib/crew/invites";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "@/lib/server/runtime";

/** Make an invite and answer with its path, /join/<token>. This is the only time the token is known. */
export async function inviteAction(title: unknown): Promise<{ path: string; expiresIso: string } | null> {
  const me = await requireCrew();
  if (typeof title !== "string" || !hasDatabase()) return null;
  const made = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => createInvite(db, me.id, title));
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("making an invite failed", e.cause).pipe(Effect.as(null)))),
  );
  revalidatePath("/admin/settings");
  return made && { path: `/join/${made.token}`, expiresIso: made.expiresAt.toISOString() };
}

export async function revokeAction(id: unknown): Promise<"cancelled" | "closed" | "failed"> {
  await requireCrew();
  if (typeof id !== "number" || !Number.isSafeInteger(id) || !hasDatabase()) return "failed";
  const done = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return (yield* use((db) => revokeInvite(db, id))) ? ("cancelled" as const) : ("closed" as const);
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("revoking an invite failed", e.cause).pipe(Effect.as("failed" as const)))),
  );
  revalidatePath("/admin/settings");
  return done;
}
