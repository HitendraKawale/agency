"use server";

// Claiming an invite: whoever holds the link writes a name and email on it (lib/crew/invites.ts). The browser then asks
// Better Auth for the emailed link itself, the same call as /sign-in, so its rate limit and BotID cover this too.
import { Effect, Schema } from "effect";
import { claimInvite, type ClaimResult } from "@/lib/crew/invites";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "@/lib/server/runtime";

const Given = Schema.Struct({ name: Schema.String, email: Schema.String, title: Schema.String, city: Schema.String, pass: Schema.String });

export async function claim(token: unknown, given: unknown): Promise<ClaimResult | "failed"> {
  const decoded = Schema.decodeUnknownExit(Given)(given);
  if (typeof token !== "string" || decoded._tag === "Failure") return "failed";
  // development without a database: /join/preview plays the whole page and saves nothing
  if (!hasDatabase()) return process.env.NODE_ENV === "production" ? "failed" : "claimed";
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => claimInvite(db, token, decoded.value));
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("claiming an invite failed", e.cause).pipe(Effect.as("failed" as const)))),
  );
}
