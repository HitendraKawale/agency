// The Pipeline's rows out of Postgres, in the shape the fixtures had (lib/platform/pipeline.ts), so the
// list, the peek and the Client page read either. The step is worked out here, never stored: closed if closed,
// paused if paused, otherwise from the proposal: accepted once signed, sent once a version is out, in revision
// once the client asks for changes to the version they have, and Request before any of that. A signed project is Active
// from the day the crew started the work.
import { and, asc, desc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { Effect } from "effect";
import { deleted, kept } from "@/lib/projects/kept";
import { quietFlag } from "@/lib/chase/clock";
import { readQuiet } from "@/lib/chase/load";
import { readHandedOver } from "@/lib/handover/load";
import { istDate, shortDate } from "@/lib/platform/format";
import type { OpenStep, PipelineData, PipelineRow, Step } from "@/lib/platform/pipeline";
import { loadFacts, type ProposalFacts } from "@/lib/proposals/load";
import { readWork } from "@/lib/work/load";
import { workOnRow } from "@/lib/work/plan";
import { Db } from "./db";
import { iconPath } from "@/lib/icons/store";
import { activity, authSession, authUser, client, crew, project, projectPerson } from "./schema";

type ProjectRow = typeof project.$inferSelect;

/** The step a project is on, and the one it has `reached` underneath a pause or a close. */
export function stepOf(p: Pick<ProjectRow, "closedAt" | "pausedAt" | "startedAt">, facts: ProposalFacts | undefined): { step: Step; reached: OpenStep } {
  const reached = reachedStep(facts, p.startedAt);
  return { step: p.closedAt ? "closed" : p.pausedAt ? "paused" : reached, reached };
}

function reachedStep(facts: ProposalFacts | undefined, startedAt: Date | null): OpenStep {
  if (facts?.acceptedAt) return startedAt ? "active" : "accepted";
  if (!facts?.sent) return "request";
  return facts.changesAt && facts.changesAt > facts.sent.at ? "revision" : "proposal";
}

/** "LC-02, version 2", with the last day the client can sign it, until they have. */
function proposalOf(facts: ProposalFacts | undefined): PipelineRow["proposal"] {
  if (!facts) return undefined;
  const { number, sent, acceptedAt } = facts;
  if (!sent) return { label: `${number}, draft` };
  if (acceptedAt) return { label: `${number}, version ${sent.version}, accepted ${shortDate(istDate(acceptedAt))}` };
  return { label: `${number}, version ${sent.version}`, validUntilIso: sent.untilIso };
}

/** Every project but the spam and deleted ones, or only the deleted ones, and the crew, with `todayIso` as the Pipeline's today. */
export const loadPipeline = Effect.fn("loadPipeline")(function* (todayIso: string, which: "kept" | "deleted" = "kept") {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<PipelineData> => {
    const [projects, clients, people, signIns] = await Promise.all([
      // a request marked spam takes its project out of the Pipeline (lib/inbox/write.ts)
      db
        .select()
        .from(project)
        .where(which === "deleted" ? deleted(db) : kept(db))
        .orderBy(desc(project.createdAt)),
      db.select().from(client),
      db.select().from(crew).where(isNull(crew.removedAt)).orderBy(asc(crew.name)),
      // each address's latest sign-in: a session starts at each sign-in
      db
        .select({ email: sql<string>`lower(${authUser.email})`, at: max(authSession.createdAt) })
        .from(authSession)
        .innerJoin(authUser, eq(authUser.id, authSession.userId))
        .groupBy(sql`lower(${authUser.email})`),
    ]);
    const ids = projects.map((p) => p.id);
    const [lines, facts, work, waits, handed, added] = await Promise.all([
      ids.length ? db.select().from(activity).where(inArray(activity.projectId, ids)).orderBy(desc(activity.at)) : [],
      loadFacts(db, ids, todayIso),
      readWork(db, ids),
      readQuiet(db, todayIso, ids),
      readHandedOver(db, ids),
      ids.length ? db.select({ projectId: projectPerson.projectId, name: projectPerson.name, email: projectPerson.email }).from(projectPerson).where(and(inArray(projectPerson.projectId, ids), isNull(projectPerson.removedAt))).orderBy(asc(projectPerson.addedAt)) : [],
    ]);
    const waitOf = new Map(waits.map(({ projectId, days, held, nudged, next }) => [projectId, { days, held, nudged, next }]));
    const clientById = new Map(clients.map((c) => [c.id, c]));
    const sharedClients = new Set(projects.filter((p) => p.sharedAt).map((p) => p.clientId));
    const signedInAt = new Map(signIns.map((s) => [s.email, s.at]));

    /** Sending a proposal makes the project due on the version's date, so it moves with that date. */
    const dueIso = (p: ProjectRow) => {
      const { sent, acceptedAt } = facts.get(p.id) ?? {};
      return sent && !acceptedAt && p.dueOn === sent.datedIso ? sent.untilIso : p.dueOn;
    };

    const rows = projects.map((p): PipelineRow => {
      const c = clientById.get(p.clientId);
      const mine = lines.filter((a) => a.projectId === p.id);
      const signedIn = c?.contactEmail ? signedInAt.get(c.contactEmail.trim().toLowerCase()) : undefined;
      const wait = waitOf.get(p.id);
      const said = p.pausedAt || p.closedAt ? {} : workOnRow(work.get(p.id), todayIso);
      return {
        id: p.id,
        clientId: p.clientId,
        name: p.name,
        summary: p.summary,
        description: p.description ?? undefined,
        ...stepOf(p, facts.get(p.id)),
        // a paused or closed project's health is nobody's worry until it is reopened
        ...said,
        // what the client was told, or else when the last phase ends
        launchIso: p.launchedOn ?? work.get(p.id)?.phases.at(-1)?.endIso ?? undefined,
        launched: p.launchedOn !== null && p.launchedOn <= todayIso,
        // what is about to happen by itself comes before an update nobody wrote
        flag: quietFlag(wait, todayIso) ?? said.flag,
        wait,
        held: p.heldAt !== null,
        handedIso: handed.get(p.id),
        proposal: proposalOf(facts.get(p.id)),
        ball: p.ball,
        urgency: p.urgency,
        source: { label: p.sourceLabel, referrer: p.referrer ?? undefined },
        valuePaise: p.valuePaise,
        // someone who left the crew has nothing
        ownerId: people.some((x) => x.id === p.ownerId) ? p.ownerId : null,
        dueIso: dueIso(p),
        activityIso: istDate(mine[0]?.at ?? p.createdAt),
        createdIso: istDate(p.createdAt),
        favicon: iconPath(p.icon),
        iconSource: p.iconSource,
        contact: { name: c?.contactName ?? p.name, role: c?.contactRole ?? undefined, email: c?.contactEmail ?? undefined },
        people: added.filter((a) => a.projectId === p.id).map(({ name, email }) => ({ name, email })),
        activity: mine.slice(0, 20).map((a) => ({ id: a.id, initials: a.initials, text: a.text, whenIso: istDate(a.at), quote: a.quote ?? undefined })),
        rev: p.rev,
        deletedIso: p.deletedAt ? istDate(p.deletedAt) : undefined,
        sharedIso: p.sharedAt ? istDate(p.sharedAt) : null,
        clientShared: sharedClients.has(p.clientId),
        clientSignedInIso: signedIn ? istDate(signedIn) : null,
      };
    });
    return { rows, crew: people.map(({ id, name, initials }) => ({ id, name, initials })), todayIso, live: true };
  });
});
