// What the minute tick enqueues when its time comes. Each job's key carries the day (or the period), so
// the ticks after the first one that day add nothing (lib/jobs/outbox.ts, `enqueue`).
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { istDate } from "@/lib/platform/format";
import { enqueue } from "./outbox";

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
});
