// The decisions out of Postgres, with their comments and what replaces what. When one was last touched, and who decided it,
// come from the audit.
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { audit, crew, decision, decisionComment, project, request } from "@/lib/db/schema";
import type { Decision, DecisionsData, Linked } from "./decision";

export const loadDecisions = Effect.fn("loadDecisions")(function* (now: Date) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<DecisionsData> => {
    const [rows, comments, people, projects, log] = await Promise.all([
      db.select().from(decision).orderBy(asc(decision.id)),
      db.select().from(decisionComment).orderBy(asc(decisionComment.id)),
      db.select({ id: crew.id, name: crew.name, initials: crew.initials }).from(crew),
      // spam and closed projects can't be picked, but one a decision is already about keeps its name
      db
        .select({ id: project.id, name: project.name, pick: sql<boolean>`${project.closedAt} is null and ${request.spamAt} is null` })
        .from(project)
        .leftJoin(request, eq(request.projectId, project.id))
        .where(or(and(isNull(project.closedAt), isNull(request.spamAt)), sql`exists (select 1 from ${decision} where ${decision.projectId} = ${project.id})`))
        .orderBy(project.name),
      db
        .select({ id: sql<number>`(${audit.after} ->> 'decisionId')::int`, action: audit.action, at: audit.at, by: audit.crewId })
        .from(audit)
        .where(sql`${audit.after} ? 'decisionId'`)
        .orderBy(asc(audit.id)),
    ]);
    const crewOf = (id: string) => people.find((p) => p.id === id) ?? { id, name: "Crew", initials: "?" };
    const linked = ({ id, title, state }: (typeof rows)[number]): Linked => ({ id, title, state });
    const decisions = rows.map((d): Decision => {
      const about = projects.find((p) => p.id === d.projectId);
      const mine = log.filter((l) => l.id === d.id);
      const newer = rows.find((r) => r.id === d.replacedBy);
      const decidedBy = d.decidedAt && mine.findLast((l) => l.action === "decide")?.by;
      return {
        id: d.id,
        title: d.title,
        context: d.context,
        decided: d.decided,
        consequences: d.consequences,
        project: about ? { id: about.id, name: about.name } : null,
        state: d.state,
        rev: d.rev,
        author: crewOf(d.crewId),
        atIso: d.at.toISOString(),
        decidedIso: d.decidedAt?.toISOString() ?? null,
        decidedBy: decidedBy ? crewOf(decidedBy).name : null,
        updatedIso: (mine.at(-1)?.at ?? d.at).toISOString(),
        edited: mine.some((l) => l.action === "edit decision" && l.by !== d.crewId),
        comments: comments.filter((c) => c.decisionId === d.id).map((c) => ({ id: c.id, author: crewOf(c.crewId), body: c.body, atIso: c.at.toISOString() })),
        newer: newer ? linked(newer) : null,
        older: rows.filter((r) => r.replacedBy === d.id).map(linked),
      };
    });
    return { decisions, projects: projects.filter((p) => p.pick).map(({ id, name }) => ({ id, name })), nowIso: now.toISOString(), live: true };
  });
});

/** How many are open, for the sidebar. */
export const countOpen = Effect.fn("countOpen")(function* () {
  const { use } = yield* Db;
  return yield* use((db) => db.$count(decision, eq(decision.state, "open")));
});
