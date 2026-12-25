// One write as one transaction, with the two ways it can say no: refused (it isn't allowed, or no longer makes
// sense) and stale (someone got there first). The Inbox (lib/inbox/write.ts) and proposals (lib/proposals/write.ts)
// write through here.
import { Effect } from "effect";
import { eq } from "drizzle-orm";
import { Db } from "@/lib/db/db";
import { project } from "@/lib/db/schema";
import type { Tx } from "@/lib/requests/save";
import { EditRefused, StaleEdit } from "./edit";

type Refusal = { kind: "refused"; reason: string } | { kind: "stale"; by: string | null; secondsAgo: number | null };
export type Outcome<A> = ({ kind: "done" } & A) | Refusal;

export const refused = (reason: string): Refusal => ({ kind: "refused", reason });

/** Run `f` in one transaction and turn a refusal into its error. */
export const transact = Effect.fnUntraced(function* <A extends object>(f: (tx: Tx) => Promise<Outcome<A>>) {
  const { use } = yield* Db;
  const outcome = yield* use((db) => db.transaction(f));
  if (outcome.kind === "refused") return yield* new EditRefused({ reason: outcome.reason });
  if (outcome.kind === "stale") return yield* new StaleEdit({ by: outcome.by, secondsAgo: outcome.secondsAgo });
  return outcome;
});

export const secondsSince = (then: Date, now: Date) => Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));

/** Project `id`, locked until the transaction ends. */
export async function lockProject(tx: Tx, id: string) {
  const [p] = await tx.select().from(project).where(eq(project.id, id)).for("update");
  return p ?? null;
}

/**
 * Whose move it is now, with the clock that counts how long a client has had it (`waiting_since`, lib/chase). Everything
 * that sets `ball` writes these two together. Handing it to them again starts the clock again.
 */
export const moveTo = (ball: "us" | "client", now: Date) => ({ ball, waitingSince: ball === "client" ? now : null });
