// The clock in India, and the hours an email that goes by itself may arrive in: 09:00 to 20:00. What someone pressed goes
// whenever they press it. The drainer (./outbox.ts) puts anything automatic that comes up at night off to the morning,
// first try or not.
import { addDays, istDate } from "@/lib/platform/format";

/** The moment it is `time` ("10:30") in India on the day `iso`. */
export const istMoment = (iso: string, time: string) => new Date(`${iso}T${time}:00+05:30`);

const OPENS = "09:00";
const CLOSES = "20:00";

/** Kinds of job that no one pressed for. */
const AUTOMATIC = new Set(["updates", "chase", "invoice-due", "costs"]);

export const isDaytime = (now: Date) => {
  const day = istDate(now);
  return now >= istMoment(day, OPENS) && now < istMoment(day, CLOSES);
};

/** The start of the hours on `iso`, when a day's emails may start going. */
export const morningOf = (iso: string) => istMoment(iso, OPENS);

/** When a job of `kind` that has come up at `now` has to wait until; null when it may run. */
export function heldUntil(kind: string, now: Date): Date | null {
  if (!AUTOMATIC.has(kind) || isDaytime(now)) return null;
  const today = morningOf(istDate(now));
  return now < today ? today : morningOf(addDays(istDate(now), 1));
}
