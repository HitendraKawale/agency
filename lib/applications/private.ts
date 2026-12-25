// Applications are personal, and a failed query's error carries its values: the name, the address, what they wrote.
// Everything that touches the tables goes through here, so only the database's own error code can reach a log.
import { Effect } from "effect";
import { DbError } from "@/lib/db/db";

const codeOf = (e: unknown): string => {
  if (typeof e !== "object" || e === null) return "unknown";
  if ("code" in e && typeof e.code === "string") return e.code;
  return "cause" in e ? codeOf(e.cause) : "unknown";
};

export const withoutDetails = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | DbError, R> =>
  effect.pipe(Effect.mapError((e) => (e instanceof DbError ? new DbError({ cause: new Error(`applications query failed (${codeOf(e.cause)})`) }) : e)));
