// What a crew write answers the page with. A server action never throws: a write that didn't happen comes back
// with the toast's words, and the page rolls its instant change back.
import { Effect } from "effect";
import type { DbError } from "@/lib/db/db";
import type { EditRefused, StaleEdit } from "@/lib/projects/edit";

/** `stale` marks a write that lost to someone else's, for a page that has to drop its own copy (the proposal's draft). */
export type Failed = { ok: false; message: string; stale?: true };
export type Saved<A extends object = object> = ({ ok: true } & A) | Failed;

/** For a crew member who may not do it; the pages leave these out, so it is seen only just after an admin changed something. */
export const NOT_YOURS = "Only an admin can let you do that.";
export const FAILED = "Didn't save. Try again.";
export const notSaved = (message = FAILED): Failed => ({ ok: false, message });

function ago(seconds: number): string {
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

/**
 * `write`'s result for the page. `did` is what the other person did when they got there first ("changed this",
 * "replied"), and `then` what that means for the page; `refused` replaces the plain failure where the page can say more,
 * and can choose by the reason, which is written for the log.
 */
export const saved = <A extends object, E extends DbError | EditRefused | StaleEdit, R>(
  write: Effect.Effect<A, E, R>,
  { did = "changed this", then = "It's up to date now.", refused = FAILED }: { did?: string; then?: string; refused?: string | ((reason: string) => string) } = {},
): Effect.Effect<Saved<A>, never, R> =>
  write.pipe(
    Effect.map((a): Saved<A> => ({ ok: true, ...a })),
    Effect.catch((e: E) => {
      switch (e._tag) {
        case "StaleEdit":
          return Effect.succeed<Failed>({
            ...notSaved(e.by && e.secondsAgo !== null ? `${e.by} ${did} ${ago(e.secondsAgo)}. ${then}` : `Someone ${did}. ${then}`),
            stale: true,
          });
        case "EditRefused":
          return Effect.logWarning(`edit refused: ${e.reason}`).pipe(Effect.as(notSaved(typeof refused === "function" ? refused(e.reason) : refused)));
        case "DbError":
          return Effect.logError("edit failed", e.cause).pipe(Effect.as(notSaved()));
      }
    }),
  );
