// Where /admin's Inbox comes from: Postgres when DATABASE_URL is set, the fixtures otherwise. A pinned `?now=`
// (development only) always reads the fixtures, since those are what the Doop frame "A1 Inbox" shows.
import { cache } from "react";
import { requireCrew } from "@/lib/auth/server";
import { may, withoutTypedAmounts } from "@/lib/crew/access";
import { loadInbox } from "@/lib/inbox/load";
import { inboxFixture } from "@/lib/platform/fixtures/inbox";
import { projectFixture } from "@/lib/platform/fixtures/project";
import { pipelineFixture } from "@/lib/platform/fixtures/pipeline";
import { istDate } from "@/lib/platform/format";
import type { InboxData, MyWork, ThreadEntry } from "@/lib/platform/inbox";
import { loadMyWork } from "@/lib/projects/my-work";
import { hasDatabase, run } from "./runtime";

/** `now` from the URL (`2026-12-02T11:00`, India time) as an instant, when it pins a moment in development. */
export const pinnedMoment = (now: string | undefined) =>
  process.env.NODE_ENV !== "production" && now && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(now) ? new Date(`${now}:00+05:30`).toISOString() : undefined;

/** The Inbox as it is now, read once per request: the page lists it and the layout counts it. */
const current = cache(async (): Promise<InboxData> => (hasDatabase() ? run(loadInbox(new Date())) : inboxFixture(new Date().toISOString())));

/** My own unfinished work on every project, read once per request like the Inbox it is listed in. */
export const myWork = cache(async (): Promise<MyWork[]> => {
  const me = await requireCrew();
  if (hasDatabase()) return run(loadMyWork(me.id, new Date()));
  const todayIso = istDate(new Date());
  return pipelineFixture(todayIso).rows.flatMap((row) =>
    projectFixture(row, todayIso)
      .tasks.filter((t) => t.who === me.id && t.kind === "work" && !t.doneIso && t.startIso <= todayIso)
      .map((t) => ({ id: t.id, title: t.title, endIso: t.endIso, projectId: row.id, project: row.name })),
  );
});

const unpricedEntry = (e: ThreadEntry): ThreadEntry => {
  if (e.kind === "event") return { ...e, text: withoutTypedAmounts(e.text) };
  return e.kind === "message" && e.verdict ? { ...e, verdict: withoutTypedAmounts(e.verdict) } : e;
};
/** As someone who may not see prices sees it: our own lines, and what the client signed, lose them. What a client wrote to us stays as it is. */
export const unpriced = (data: InboxData): InboxData => ({
  ...data,
  items: data.items.map((i) => (i.kind === "event" ? { ...i, line: withoutTypedAmounts(i.line) } : i)),
  threads: data.threads.map((t) => ({
    ...t,
    ...(t.signed && { signed: { ...t.signed, lines: t.signed.lines.map((l) => ({ ...l, label: withoutTypedAmounts(l.label), basis: withoutTypedAmounts(l.basis) })) } }),
    entries: t.entries.map(unpricedEntry),
  })),
});

/** For whoever is signed in: the prices are taken out here for someone who may not see them. */
export async function inboxData(now?: string): Promise<InboxData> {
  const pinned = pinnedMoment(now);
  const [me, data] = await Promise.all([requireCrew(), pinned ? inboxFixture(pinned) : current()]);
  return may(me, "money") ? data : unpriced(data);
}
