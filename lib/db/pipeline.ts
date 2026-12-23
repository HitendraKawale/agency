// The Pipeline's rows out of Postgres, in the shape the fixtures had (lib/platform/pipeline.ts), so the
// list, the peek and the Client page read either. The step is worked out here, never stored: closed if
// closed, paused if paused, otherwise Request until proposals exist (M2).
import { asc, desc, eq, inArray, isNotNull, max, notInArray, sql } from "drizzle-orm";
import { Effect } from "effect";
import { istDate } from "@/lib/platform/format";
import type { PipelineData, PipelineRow, Step } from "@/lib/platform/pipeline";
import { Db } from "./db";
import { activity, authSession, authUser, client, crew, project, request } from "./schema";

type ProjectRow = typeof project.$inferSelect;

export const stepOf = (p: Pick<ProjectRow, "closedAt" | "pausedAt">): Step => (p.closedAt ? "closed" : p.pausedAt ? "paused" : "request");

/** Every project but the spam ones, and the crew, with `todayIso` as the Pipeline's today. */
export const loadPipeline = Effect.fn("loadPipeline")(function* (todayIso: string) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<PipelineData> => {
    const [projects, clients, people, signIns] = await Promise.all([
      // a request marked spam takes its project out of the Pipeline (lib/inbox/write.ts)
      db
        .select()
        .from(project)
        .where(notInArray(project.id, db.select({ id: request.projectId }).from(request).where(isNotNull(request.spamAt))))
        .orderBy(desc(project.createdAt)),
      db.select().from(client),
      db.select().from(crew).orderBy(asc(crew.name)),
      // each address's latest sign-in: a session starts at each sign-in
      db
        .select({ email: sql<string>`lower(${authUser.email})`, at: max(authSession.createdAt) })
        .from(authSession)
        .innerJoin(authUser, eq(authUser.id, authSession.userId))
        .groupBy(sql`lower(${authUser.email})`),
    ]);
    const ids = projects.map((p) => p.id);
    const lines = ids.length ? await db.select().from(activity).where(inArray(activity.projectId, ids)).orderBy(desc(activity.at)) : [];
    const clientById = new Map(clients.map((c) => [c.id, c]));
    const sharedClients = new Set(projects.filter((p) => p.sharedAt).map((p) => p.clientId));
    const signedInAt = new Map(signIns.map((s) => [s.email, s.at]));

    const rows = projects.map((p): PipelineRow => {
      const c = clientById.get(p.clientId);
      const mine = lines.filter((a) => a.projectId === p.id);
      const signedIn = c?.contactEmail ? signedInAt.get(c.contactEmail.trim().toLowerCase()) : undefined;
      return {
        id: p.id,
        clientId: p.clientId,
        name: p.name,
        summary: p.summary,
        description: p.description ?? undefined,
        step: stepOf(p),
        ball: p.ball,
        source: { label: p.sourceLabel, referrer: p.referrer ?? undefined },
        valuePaise: p.valuePaise,
        ownerId: p.ownerId,
        dueIso: p.dueOn,
        activityIso: istDate(mine[0]?.at ?? p.createdAt),
        createdIso: istDate(p.createdAt),
        favicon: null,
        contact: { name: c?.contactName ?? p.name, role: c?.contactRole ?? undefined, email: c?.contactEmail ?? undefined },
        activity: mine.slice(0, 20).map((a) => ({ id: a.id, initials: a.initials, text: a.text, whenIso: istDate(a.at), quote: a.quote ?? undefined })),
        rev: p.rev,
        sharedIso: p.sharedAt ? istDate(p.sharedAt) : null,
        clientShared: sharedClients.has(p.clientId),
        clientSignedInIso: signedIn ? istDate(signedIn) : null,
      };
    });
    return { rows, crew: people.map(({ id, name, initials }) => ({ id, name, initials })), todayIso, live: true };
  });
});
