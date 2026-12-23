// What a crew write answers the page with. A server action never throws: a write that didn't happen comes back
// with the toast's words, and the page rolls its instant change back.
import { Effect } from "effect";
import type { DbError } from "@/lib/db/db";
import type { EditRefused, StaleEdit } from "@/lib/projects/edit";

export type Saved<A extends object = object> = ({ ok: true } & A) | { ok: false; message: string };

export const FAILED = "Didn't save. Try again.";
export const notSaved = (message = FAILED): { ok: false; message: string } => ({ ok: false, message });

function ago(seconds: number): string {
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

/**
 * `write`'s result for the page. `did` is what the other person did when they got there first ("changed this",
 * "replied"); `refused` replaces the plain failure where the page can say more.
 */
export const saved = <A extends object, E extends DbError | EditRefused | StaleEdit, R>(
  write: Effect.Effect<A, E, R>,
  { did = "changed this", refused = FAILED }: { did?: string; refused?: string } = {},
): Effect.Effect<Saved<A>, never, R> =>
  write.pipe(
    Effect.map((a): Saved<A> => ({ ok: true, ...a })),
    Effect.catch((e: E) => {
      switch (e._tag) {
        case "StaleEdit":
          return Effect.succeed(notSaved(e.by && e.secondsAgo !== null ? `${e.by} ${did} ${ago(e.secondsAgo)}. It's up to date now.` : `Someone ${did}. It's up to date now.`));
        case "EditRefused":
          return Effect.logWarning(`edit refused: ${e.reason}`).pipe(Effect.as(notSaved(refused)));
        case "DbError":
          return Effect.logError("edit failed", e.cause).pipe(Effect.as(notSaved()));
      }
    }),
  );
