// What a client sees of a list whose rows are never edited: a file we delivered (lib/handover) or a monthly cost (lib/costs).
// Changing a row ends it and adds another, taking it off only ends it, and the crew can undo either for 10 seconds. So a new
// row isn't there until then, and one that has ended still is.
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { audit } from "@/lib/db/schema";
import { UNDO_MS } from "@/lib/jobs/outbox";

type Row = { id: number; at: Date; endedAt: Date | null };

/** The row that took each ended row's place, or null when it was only taken off, by its id. `ended` is what the audit rows of `action` call it. */
export async function readReplaced(db: Pick<Database, "select">, projectId: string, action: "file" | "monthly cost", ended: "removed" | "ended"): Promise<Map<unknown, unknown>> {
  const rows = await db.select({ after: audit.after }).from(audit).where(and(eq(audit.projectId, projectId), eq(audit.action, action))).orderBy(asc(audit.id));
  return new Map(rows.map(({ after }) => [after[ended], after.added]));
}

/** Ended while it could still be taken back, so the client never saw it. */
const neverSeen = (r: Row) => r.endedAt !== null && r.endedAt.getTime() - r.at.getTime() < UNDO_MS;

/**
 * The rows the client has at `settled`, 10 seconds ago. One they never saw is left out, and the row it replaced stays until
 * what came after it can't be undone. `takenOff` says a row is going, with nothing in its place.
 */
export function settledRows<R extends Row>(rows: readonly R[], replaced: Map<unknown, unknown>, settled: Date): (R & { takenOff: boolean })[] {
  const nextOf = (r: R) => rows.find((x) => x.id === replaced.get(r.id));
  return rows.flatMap((r) => {
    let last = r;
    for (let n = nextOf(r); n && neverSeen(n); n = nextOf(n)) last = n;
    if (r.at > settled || neverSeen(r) || (last.endedAt !== null && last.endedAt <= settled)) return [];
    let newest = last;
    for (let n = nextOf(last); n; n = nextOf(n)) newest = n;
    return [{ ...r, takenOff: newest.endedAt !== null }];
  });
}
