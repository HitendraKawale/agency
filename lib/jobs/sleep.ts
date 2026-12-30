// Whether a tick needs the database. Neon sleeps after 5 idle minutes and bills every minute it is awake, so a database
// asked something on each of the Worker's quarter-hour ticks is up a third of the day for nothing, and one woken every hour
// still two hours a day. With nothing due it now wakes once a day, at 09:00 in India. Instead each full tick
// leaves a note in Vercel's runtime cache: when it ran, and when the first waiting job can go. A tick that finds the note,
// no job due and no moment passed answers without asking the database (app/api/jobs/tick/route.ts).
//
// The note is only ever a reason to sleep. Without it (a new region, an eviction, a dev machine) the tick runs in full,
// and a request that queues a job takes it away (`staySending`, lib/server/runtime.ts). `pnpm blank:prod` can't reach the
// cache, so what it queues waits for the next 09:00 at most.
import { getCache } from "@vercel/functions";
import { Schema } from "effect";

const Rest = Schema.Struct({ ranAt: Schema.Number, nextAt: Schema.NullOr(Schema.Number) });
/** What the last full tick left for the next. `nextAt`: when the first waiting job can go, null when none is waiting. */
export type Rest = typeof Rest.Type;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** India is 5:30 ahead of UTC. */
const IST = 5.5 * HOUR;

/**
 * The one time a day a tick wakes the database with nothing due: 09:00 in India, after midnight in India. It runs the
 * checks (lib/checks/run.ts), the digest, the reminders and quiet projects of the day, Tuesday and Friday's updates and
 * the monthly costs on the 1st (lib/jobs/due.ts), which all go from 09:00.
 */
const WAKE = 9 * HOUR;

/** True when 09:00 in India falls after `from` and by `to`. */
const passed = (from: number, to: number) => Math.floor((to + IST - WAKE) / DAY) > Math.floor((from + IST - WAKE) / DAY);

/** True when the tick at `now` has to ask the database: no note, a job due, or 09:00 passed since the last full tick. */
export const needsDatabase = (rest: Rest | null, now: number) => rest === null || (rest.nextAt !== null && rest.nextAt <= now) || passed(rest.ranAt, now);

const KEY = "tick-rest";
const cache = () => getCache({ namespace: "jobs" });

/** The note the last full tick left, or null when there is none or the cache doesn't answer. */
export async function readRest(): Promise<Rest | null> {
  try {
    const value = await cache().get(KEY);
    return Schema.is(Rest)(value) ? value : null;
  } catch (e) {
    console.error("tick: couldn't read the note, asking the database", e);
    return null;
  }
}

/** Leave the note for the next tick. Kept a day, so at worst a lost note costs one extra full tick. */
export async function saveRest(rest: Rest): Promise<void> {
  try {
    await cache().set(KEY, rest, { ttl: DAY / 1000, name: "tick rest" });
  } catch (e) {
    console.error("tick: couldn't leave the note, the next tick asks the database", e);
  }
}

/** Take the note away, so the next tick asks the database: a job was queued that it doesn't know about. */
export async function forgetRest(): Promise<void> {
  try {
    await cache().delete(KEY);
  } catch (e) {
    // the note stays, so a job that isn't sent at once waits for the next 09:00 at most
    console.error("tick: couldn't take the note away", e);
  }
}
