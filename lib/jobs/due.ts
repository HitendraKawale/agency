// What the tick enqueues when its time comes. Each job's key carries the day (or the period), so
// the ticks after the first one that day add nothing (lib/jobs/outbox.ts, `enqueue`).
import { Effect } from "effect";
import { enqueueChase, startClocks } from "@/lib/chase/steps";
import { Db } from "@/lib/db/db";
import { enqueueReminders } from "@/lib/invoices/remind";
import { istDate } from "@/lib/platform/format";
import { dropUnsent } from "@/lib/projects/files";
import { enqueueCosts } from "./costs";
import { enqueue } from "./outbox";
import { enqueueUpdates } from "./work";

/** The hour and minute in India at `at`, as minutes since midnight. */
const istMinutes = (at: Date) => {
  const [h = 0, m = 0] = at
    .toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })
    .split(":")
    .map(Number);
  return h * 60 + m;
};

/** 09:00 in India: the requests digest (lib/jobs/digest.ts). */
const DIGEST_AT = 9 * 60;

/** Enqueue every job that is due at `now` and not enqueued yet. */
export const enqueueDue = Effect.fn("enqueueDue")(function* (now: Date) {
  const { use } = yield* Db;
  if (istMinutes(now) >= DIGEST_AT) yield* use((db) => enqueue(db, { kind: "digest", key: `digest:${istDate(now)}`, runAfter: now }));
  // Tuesday and Friday at 09:00: what we posted, to each client it is news for (lib/jobs/work.ts)
  yield* use((db) => enqueueUpdates(db, now));
  yield* startClocks(now);
  // from 09:00 to 20:00, each only while an admin has it on: quiet projects, unpaid invoices, and monthly costs on the 1st
  yield* enqueueChase(now);
  yield* enqueueReminders(now);
  yield* enqueueCosts(now);
  yield* use((db) => dropUnsent(db, now));
});
