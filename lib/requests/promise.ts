// The day someone who wrote to us hears back: the evening of the next working day in India. /contact says it before and after
// Send, the first email and the request's own page repeat it, and it is kept on the request (`answer_by`). Pure, because the
// form works it out in the browser too.
import { addDays, istDate } from "@/lib/platform/format";

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** The day a request sent at `at` is answered by, `YYYY-MM-DD` in India: the day after, or Monday over a weekend. */
export function answerBy(at: Date): string {
  let day = addDays(istDate(at), 1);
  while (weekday(day) === 0 || weekday(day) === 6) day = addDays(day, 1);
  return day;
}

/**
 * The day a client who says something is broken hears back by. When nobody can use the site it is the next day, weekends
 * too; anything else is the next working day, as for a request.
 */
export const hearBy = (at: Date, blocking: boolean): string => (blocking ? addDays(istDate(at), 1) : answerBy(at));

/** The moment "evening" ends, which is when one we haven't answered is late. */
export const eveningEnds = (iso: string): Date => new Date(`${iso}T19:00:00+05:30`);

/** "Thursday evening". The day is never more than three days off, so its name is enough. */
export const eveningOf = (iso: string): string => `${new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} evening`;
