// What the tick looks at, and what its results add up to: whether each part works now, how it has done over 90
// days, and the incidents. Pure; lib/checks/run.ts measures and lib/checks/load.ts reads.
import { addDays, istDate, shortDate } from "@/lib/platform/format";

export const checks = ["database", "outbox", "email", "worker"] as const;
export type Check = (typeof checks)[number];
/** `timed`: its milliseconds are how long that part took to answer, so they are worth showing. */
export const checkInfo: Record<Check, { name: string; what: string; timed: boolean }> = {
  database: { name: "Database", what: "Reads and writes", timed: true },
  outbox: { name: "Jobs", what: "Nothing overdue", timed: false },
  email: { name: "Email", what: "No email gave up in the last day", timed: false },
  worker: { name: "Realtime Worker", what: "Answers the contact form and Ask anything", timed: true },
};
export const isCheck = (name: string): name is Check => checks.some((c) => c === name);

/**
 * How far apart two runs of a check are: a day. Each runs on the first full tick of a day in India (lib/checks/run.ts),
 * which is 09:00 at the latest, since the tick wakes the database then whatever is due (lib/jobs/sleep.ts).
 */
export const EVERY_MS = 24 * 60 * 60_000;
export const KEEP_DAYS = 90;
/**
 * This long with no run at all means the tick stopped or the database refused the write: both leave nothing behind.
 * While every day has a run they are at most 33 hours apart (00:00 one day, 09:00 the next), so a missed day shows.
 */
export const GAP_MS = 36 * 60 * 60_000;

/** A run where a check changed between passing and failing, or its first or last. `n` counts that check's runs in order. */
export type Turn = { name: string; ok: boolean; atIso: string; detail: string | null; n: number };

export type Incident = { check: Check | null; fromIso: string; /** null while it goes on */ toIso: string | null; runs: number; detail: string | null };

/**
 * Two or more failures in a row are an incident; one alone is a bad day, which the day's bar shows. `turns` are each
 * check's first run, every run that differs from the one before, and its last, oldest first.
 */
export function incidentsOf(turns: readonly Turn[]): Incident[] {
  return checks.flatMap((check) => {
    const mine = turns.filter((t) => t.name === check).sort((a, b) => a.n - b.n);
    const found: Incident[] = [];
    let began: Turn | null = null;
    for (const t of mine) {
      if (!t.ok) {
        began ??= t;
        continue;
      }
      if (began && t.n - began.n > 1) found.push({ check, fromIso: began.atIso, toIso: t.atIso, runs: t.n - began.n, detail: began.detail });
      began = null;
    }
    const last = mine.at(-1);
    if (began && last && last.n > began.n) found.push({ check, fromIso: began.atIso, toIso: null, runs: last.n - began.n + 1, detail: last.detail });
    return found;
  });
}

/** The stretches nothing was recorded, as incidents of no one check. The open one runs from the last run to now. */
export const silences = (gaps: readonly { fromIso: string; toIso: string }[], lastIso: string | null, now: Date): Incident[] => [
  ...gaps.map((g) => ({ check: null, ...g, runs: 0, detail: null })),
  ...(lastIso && now.getTime() - Date.parse(lastIso) > GAP_MS ? [{ check: null, fromIso: lastIso, toIso: null, runs: 0, detail: null }] : []),
];

export const newestFirst = (list: readonly Incident[]) => [...list].sort((a, b) => b.fromIso.localeCompare(a.fromIso));

/** `silent`: minutes nothing was recorded, which `failed` counts too. */
export type Day = { iso: string; runs: number; failed: number; silent?: number };

/**
 * The database's days with its silences counted as failures. A write it refused is never stored, so its rows alone would
 * always say it was fine.
 */
export function withSilences(days: readonly Day[], quiet: readonly { fromIso: string; toIso: string | null }[], now: Date): Day[] {
  return days.map((d) => {
    const start = Date.parse(`${d.iso}T00:00:00+05:30`);
    const end = Math.min(start + 86_400_000, now.getTime());
    const ms = quiet.reduce((sum, q) => sum + Math.max(0, Math.min(end, q.toIso ? Date.parse(q.toIso) : now.getTime()) - Math.max(start, Date.parse(q.fromIso))), 0);
    const missed = Math.round(ms / EVERY_MS);
    return missed ? { ...d, runs: d.runs + missed, failed: d.failed + missed, silent: Math.round(ms / 60_000) } : d;
  });
}

/** The last 90 days in India ending today, with an empty day where nothing ran. */
export function lastDays(days: readonly Day[], now: Date): Day[] {
  const today = istDate(now);
  return Array.from({ length: KEEP_DAYS }, (_, i) => {
    const iso = addDays(today, i - KEEP_DAYS + 1);
    return days.find((d) => d.iso === iso) ?? { iso, runs: 0, failed: 0 };
  });
}

/**
 * A day is bad when its one run failed, or two of its runs did (days from before the checks went daily ran every hour,
 * and the database's days count its silences as runs too); one failure among more is "some".
 */
export type DayTone = "none" | "ok" | "some" | "bad";
export const toneOf = (d: Day): DayTone => (d.runs === 0 ? "none" : d.failed === 0 ? "ok" : d.failed >= 2 || d.failed === d.runs ? "bad" : "some");
export const dayLine = (d: Day) => `${shortDate(d.iso)}: ${d.runs === 0 ? "nothing measured" : d.silent ? `nothing recorded for ${spell(d.silent)}` : d.failed === 0 ? "worked" : `failed ${d.failed} of ${d.runs}`}`;

/** Below this many runs a percentage says more than is known, so the count is given. */
const ENOUGH = 100;
/** "99.98%", never rounded up to 100, or "11 of 12" while there are few runs. */
export function uptime(runs: number, failed: number): string {
  if (runs === 0) return "Not yet";
  if (runs < ENOUGH) return `${runs - failed} of ${runs}`;
  if (failed === 0) return "100%";
  return `${(Math.floor(((runs - failed) / runs) * 10_000) / 100).toFixed(2)}%`;
}

export const msLabel = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

/** "40 min", "3 h 10 min", "2 days". */
export function lasted(fromIso: string, toIso: string): string {
  return spell(Math.max(1, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000)));
}
function spell(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  return `${Math.round(hours / 24)} days`;
}
