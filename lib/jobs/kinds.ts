// What a job looks like on /admin/jobs: its group, what it is called and what its error means in plain words. Pure. A kind
// that isn't named here still reads well: "invoice-reminder" is "Invoice reminder". Add one where its words can be better.
import type { GlyphState } from "@/components/platform/status-glyph";
import { shortDate } from "@/lib/platform/format";
import type { Job } from "./outbox";

const names = new Map(Object.entries({
  digest: "Send the requests digest",
  received: "Tell someone we have their request",
  choose: "Ask which project a request is for",
  icon: "Fetch a project's icon",
  added: "Tell someone they were added to a project",
  reply: "Send a reply",
  broken: "Tell us something is broken",
  fixed: "Tell a client it's fixed",
  proposal: "Send a proposal",
  invoice: "Send an invoice",
  receipt: "Send a receipt",
  update: "Send an update",
  updates: "Send the week's updates",
  approval: "Ask to approve a phase",
  need: "Ask for something we need",
  change: "Send the price of a change",
  ready: "Ask to try a change",
  chase: "Warn a client who has gone quiet",
  nudge: "Nudge a client",
  "invoice-due": "Invoice reminder",
  costs: "Send monthly costs",
  handover: "Send a handover",
  quote: "Ask about a quote",
  payout: "Tell a referrer about a payout",
  "referral-share": "Tell a referrer what they earned",
  "referrer-link": "Email a referrer their joining link",
  "referral-invite": "Welcome someone a referrer invited",
  applicant: "Answer an applicant",
  broadcast: "Send a broadcast",
  "broadcast-test": "Test a broadcast",
}));

export function jobName(kind: string): string {
  const known = names.get(kind);
  if (known) return known;
  const words = kind.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[^A-Za-z0-9]+/g, " ").trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Job";
}

/** The day a job is for, out of a key like `digest:2026-12-06`; null when it has none. */
export const dayOfKey = (key: string): string | null => /:(\d{4}-\d{2}-\d{2})(?:$|:)/.exec(key)?.[1] ?? null;

/** Why a try failed, in a sentence. What isn't recognised is given as it was, cut to a line. */
export function plainError(error: string): string {
  const resend = /^Resend (\d{3})/.exec(error)?.[1];
  if (resend) {
    const status = Number(resend);
    if (status === 429) return "Resend was too busy to take it";
    if (status === 401 || status === 403) return "Resend didn't accept our key";
    if (status >= 500) return `Resend was having trouble (${status})`;
    return `Resend refused it (${status})`;
  }
  if (/RESEND_API_KEY/.test(error)) return "There is no key to send email with";
  if (/^no handler for/.test(error)) return "Nothing here knows how to run it";
  if (/no (contact )?email|no address/i.test(error)) return "There is no address to send it to";
  if (/^database:/.test(error)) return "The database didn't answer";
  if (/TimeoutError|timed out|aborted/i.test(error)) return "It took too long to answer";
  if (/fetch failed|ECONN|ENOTFOUND/.test(error)) return "The network failed";
  const line = error.split("\n")[0]?.trim() ?? "";
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
}

export const jobGroups = ["dead", "waiting", "running", "done", "dismissed"] as const;
export type JobGroup = (typeof jobGroups)[number];
export const groupLabel: Record<JobGroup, string> = { dead: "Dead", waiting: "Waiting", running: "Running", done: "Done in the last day", dismissed: "Dismissed" };
export const groupGlyph: Record<JobGroup, GlyphState> = { dead: "failed", waiting: "waiting", running: "active", done: "done", dismissed: "closed" };

export type JobRow = {
  id: number;
  group: JobGroup;
  /** "Send an invoice" */
  name: string;
  /** "Lumen Clinics, INV-26-27/004"; "" when nothing in it says */
  about: string;
  projectId: string | null;
  tries: number;
  createdIso: string;
  /** when it died, finished, or runs next */
  atIso: string;
  /** the last try's failure in plain words, and as it came; null for anyone but an admin, since it can hold an address or an amount */
  reason: string | null;
  error: string | null;
  /** its key and what it carries, for an admin */
  details: { label: string; value: string }[] | null;
};

/** `totals` counts every job, and `jobs` has the first of a long group. */
export type JobsData = { jobs: JobRow[]; totals: Record<JobGroup, number>; nowIso: string };

export function groupOf(job: Pick<Job, "deadAt" | "doneAt" | "lockedUntil">, dismissed: boolean, now: Date): JobGroup {
  if (job.deadAt) return dismissed ? "dismissed" : "dead";
  if (job.doneAt) return "done";
  return job.lockedUntil && job.lockedUntil > now ? "running" : "waiting";
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayIn = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** A moment as a row shows it: "10:14" today, "9 Dec" before. */
export const momentLabel = (iso: string, nowIso: string) => (dayIn(iso) === dayIn(nowIso) ? clock(iso) : shortDate(dayIn(iso)));
/** The same in full: "9 Dec, 10:14". */
export const fullMoment = (iso: string) => `${shortDate(dayIn(iso))}, ${clock(iso)}`;

/** The tick comes on every quarter of an hour (realtime/worker.ts). */
const TICK_MS = 15 * 60_000;

/** When a waiting job runs: "Any moment" for one just pressed; one that has had `tries` goes on the tick after it is due, "In 4 min", "In 2 h". */
export function whenNext(atIso: string, nowIso: string, tries = 0): string {
  const now = Date.parse(nowIso);
  const at = Date.parse(atIso);
  if (tries === 0 && Math.abs(at - now) <= 60_000) return "Any moment";
  const minutes = Math.ceil((Math.ceil(Math.max(at, now) / TICK_MS) * TICK_MS - now) / 60_000);
  if (minutes <= 1) return "Any moment";
  if (minutes < 60) return `In ${minutes} min`;
  return minutes < 48 * 60 ? `In ${Math.round(minutes / 60)} h` : shortDate(dayIn(atIso));
}
