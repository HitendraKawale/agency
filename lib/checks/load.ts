// /admin/checks out of `check_run`. The database does the adding up: a check has 26,000 runs in 90 days, and the page
// needs its days, its last run and the runs where it changed.
import { sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { checkRun } from "@/lib/db/schema";
import { checks, GAP_MS, incidentsOf, isCheck, KEEP_DAYS, lastDays, newestFirst, silences, withSilences, type Check, type Day, type Incident, type Turn } from "./checks";

export type CheckNow = {
  check: Check;
  ok: boolean;
  detail: string | null;
  atIso: string;
  days: Day[];
  runs: number;
  failed: number;
  /** 19 of 20 answers were at least this quick, over 90 days */
  p95: number;
};
export type Timing = { check: Check; points: { atIso: string; ms: number }[] };
export type ChecksData = { checks: CheckNow[]; incidents: Incident[]; timings: Timing[]; lastIso: string | null; nowIso: string };

export const loadChecks = Effect.fn("loadChecks")(function* (now: Date = new Date()) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<ChecksData> => {
    const since = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
    const ms = (column: string) => sql.raw(`(extract(epoch from ${column}) * 1000)::float8`);
    const [days, p95s, turns, gaps, recent] = await Promise.all([
      db.execute<{ name: string; iso: string; runs: number; failed: number }>(sql`
        select name, to_char(at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as iso, count(*)::int as runs, (count(*) filter (where not ok))::int as failed
        from ${checkRun} where at > ${since} and at <= ${now} group by 1, 2`),
      db.execute<{ name: string; p95: number }>(sql`select name, percentile_disc(0.95) within group (order by ms)::int as p95 from ${checkRun} where at > ${since} and at <= ${now} group by 1`),
      db.execute<{ name: string; ok: boolean; at: number; detail: string | null; n: number }>(sql`
        select name, ok, ${ms("at")} as at, detail, n from (
          select name, ok, at, detail, (row_number() over w)::int as n, lag(ok) over w as was, lead(ok) over w as next
          from ${checkRun} where at > ${since} and at <= ${now} window w as (partition by name order by at, id)
        ) r where was is null or was <> ok or next is null order by name, n`),
      db.execute<{ from: number; to: number }>(sql`
        select ${ms('"from"')} as "from", ${ms('"to"')} as "to" from (
          select lag(at) over (order by at) as "from", at as "to" from ${checkRun} where name = 'database' and at > ${since} and at <= ${now}
        ) r where "to" - "from" > ${`${GAP_MS} milliseconds`}::interval`),
      db.execute<{ name: string; at: number; ms: number }>(sql`select name, ${ms("at")} as at, ms from ${checkRun} where at > ${new Date(now.getTime() - 86_400_000)} and at <= ${now} order by at`),
    ]);
    const iso = (at: number) => new Date(at).toISOString();
    const story: Turn[] = turns.rows.map(({ at, ...t }) => ({ ...t, atIso: iso(at) }));
    const lastIso = story.filter((t) => t.name === "database").at(-1)?.atIso ?? null;
    const quiet = silences(gaps.rows.map((g) => ({ fromIso: iso(g.from), toIso: iso(g.to) })), lastIso, now);
    return {
      checks: checks.flatMap((check): CheckNow[] => {
        const last = story.filter((t) => t.name === check).at(-1);
        if (!last) return [];
        const all = lastDays(days.rows.filter((d) => d.name === check).map(({ iso, runs, failed }) => ({ iso, runs, failed })), now);
        const mine = check === "database" ? withSilences(all, quiet, now) : all;
        const sum = (f: (d: Day) => number) => mine.reduce((n, d) => n + f(d), 0);
        return [{ check, ok: last.ok, detail: last.detail, atIso: last.atIso, days: mine, runs: sum((d) => d.runs), failed: sum((d) => d.failed), p95: p95s.rows.find((p) => p.name === check)?.p95 ?? 0 }];
      }),
      incidents: newestFirst([...incidentsOf(story), ...quiet]),
      timings: checks.map((check) => ({ check, points: recent.rows.filter((r) => isCheck(r.name) && r.name === check).map((r) => ({ atIso: iso(r.at), ms: r.ms })) })),
      lastIso,
      nowIso: now.toISOString(),
    };
  });
});
