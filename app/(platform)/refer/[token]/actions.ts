"use server";

// What a referrer's joining link does when someone presses it (lib/referrals/join.ts). Typing an address keeps the link in a
// cookie only Better Auth's endpoints are sent, so the code that follows is for this browser. Someone signed in as a client
// has proven their address already and joins at once.
import { cookies } from "next/headers";
import { currentViewer } from "@/lib/auth/server";
import { Db, type Database } from "@/lib/db/db";
import { acceptJoining, claimJoining, JOIN_COOKIE, type Claimed, type Joined } from "@/lib/referrals/join";
import { hasDatabase, run } from "@/lib/server/runtime";
import { Effect } from "effect";

const ask = <A>(f: (db: Database) => Promise<A>, failed: A) =>
  run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(f);
    }).pipe(Effect.catchTag("DbError", (e) => Effect.logError("a joining link failed", e.cause).pipe(Effect.as(failed)))),
  );

export async function claimJoiningAction(token: unknown, email: unknown): Promise<Claimed | "failed"> {
  if (typeof token !== "string" || typeof email !== "string" || !hasDatabase()) return "failed";
  const said = await ask<Claimed | "failed">((db) => claimJoining(db, token, email), "failed");
  if (said === "claimed") (await cookies()).set(JOIN_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 3600, path: "/api/auth" });
  return said;
}

/** Join as the client who is signed in here. */
export async function joinAsAction(token: unknown): Promise<Joined | "failed"> {
  const me = await currentViewer();
  if (typeof token !== "string" || me?.kind !== "client" || !hasDatabase()) return "failed";
  const said = await ask<Claimed | "failed">((db) => claimJoining(db, token, me.email), "failed");
  if (said !== "claimed") return said === "failed" ? "failed" : "dead";
  return ask<Joined | "failed">((db) => acceptJoining(db, token, me.email), "failed");
}
