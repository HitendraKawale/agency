// Reading the work out of Postgres: one loader for the Pipeline, the Client page, the Inbox and /c, so they agree. A
// project is in the answer once its proposal is signed.
//
// `settled` is for the client: nothing a crew member can still take back is there yet. What was started, asked, approved
// by phone, posted or marked as received after it is read as if it hadn't happened.
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { acceptance, audit, crew, needReceived, outbox, phaseProgress, project, proposalVersion, workUpdate } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import type { Mailed, Work, WorkNeed, WorkPhase, WorkUpdate } from "./plan";

type Reader = Pick<Database, "select">;

/** The outbox keys of the emails the work sends. Asking again is another email. */
export const updateKey = (updateId: number) => `update:${updateId}`;
export const approvalKey = (projectId: string, phaseId: string, askedAt: Date) => `approval:${projectId}:${phaseId}:${askedAt.getTime()}`;
export const needKey = (projectId: string, needId: string, at: Date) => `need:${projectId}:${needId}:${at.getTime()}`;

export async function readWork(db: Reader, projectIds: string[], settled?: Date): Promise<Map<string, Work>> {
  if (projectIds.length === 0) return new Map();
  const signed = await db
    .select({ id: acceptance.projectId, content: proposalVersion.content, startedAt: project.startedAt })
    .from(acceptance)
    .innerJoin(proposalVersion, eq(proposalVersion.id, acceptance.versionId))
    .innerJoin(project, eq(project.id, acceptance.projectId))
    .where(inArray(acceptance.projectId, projectIds));
  const ids = signed.map((s) => s.id);
  if (ids.length === 0) return new Map();
  const [progress, received, posted, moves, marks] = await Promise.all([
    db.select({ p: phaseProgress, crewName: crew.name }).from(phaseProgress).leftJoin(crew, eq(crew.id, phaseProgress.approvedCrew)).where(inArray(phaseProgress.projectId, ids)),
    db.select().from(needReceived).where(inArray(needReceived.projectId, ids)),
    db.select({ u: workUpdate, name: crew.name, initials: crew.initials }).from(workUpdate).innerJoin(crew, eq(crew.id, workUpdate.crewId)).where(inArray(workUpdate.projectId, ids)).orderBy(desc(workUpdate.id)),
    // where a phase ended before an update that can still be taken back
    settled ? db.select({ projectId: audit.projectId, before: audit.before }).from(audit).where(and(inArray(audit.projectId, ids), eq(audit.action, "post update"), gt(audit.at, settled))).orderBy(asc(audit.id)) : [],
    // and what had arrived before someone said it had, or hadn't
    settled ? db.select({ projectId: audit.projectId, before: audit.before, at: audit.at }).from(audit).where(and(inArray(audit.projectId, ids), inArray(audit.action, ["need received", "need not received"]), gt(audit.at, settled))).orderBy(asc(audit.id)) : [],
  ]);
  const keys = [...posted.map(({ u }) => updateKey(u.id)), ...progress.flatMap(({ p }) => (p.askedAt ? [approvalKey(p.projectId, p.phaseId, p.askedAt)] : []))];
  const jobs = keys.length ? await db.select({ key: outbox.key, doneAt: outbox.doneAt, deadAt: outbox.deadAt }).from(outbox).where(inArray(outbox.key, keys)) : [];
  const mailed = (key: string): Mailed => {
    const job = jobs.find((j) => j.key === key);
    return job ? (job.deadAt ? "failed" : job.doneAt ? "sent" : "sending") : null;
  };

  return new Map(
    signed.map(({ id, content, startedAt }): [string, Work] => {
      const mine = progress.filter((x) => x.p.projectId === id);
      const early = (at: Date | null) => at !== null && settled !== undefined && at > settled;
      const start = early(startedAt) ? null : startedAt;
      // an approval taken by phone starts the next phase in the same moment, so both wait
      const waiting = new Set([...(early(startedAt) ? [startedAt?.getTime()] : []), ...mine.filter((x) => x.p.approvedCrew && early(x.p.approvedAt)).map((x) => x.p.approvedAt?.getTime())]);

      const phases = content.phases.map((phase): WorkPhase => {
        const found = mine.find((x) => x.p.phaseId === phase.id);
        const p = found?.p;
        const hiddenMove = moves.find((m) => m.projectId === id && movedIn(m.before, phase.id) !== undefined);
        const movedTo = hiddenMove ? (movedIn(hiddenMove.before, phase.id) ?? null) : (p?.movedTo ?? null);
        const approvedAt = p?.approvedAt && !waiting.has(p.approvedAt.getTime()) ? p.approvedAt : null;
        const askedAt = p?.askedAt && !approvedAt && !early(p.askedAt) ? p.askedAt : null;
        const begun = Boolean(p?.startedAt && !waiting.has(p.startedAt.getTime()));
        return {
          id: phase.id,
          name: phase.name.trim(),
          lines: phase.lines.map((l) => l.title.trim()).filter(Boolean),
          startIso: phase.startIso,
          endIso: movedTo ?? phase.endIso,
          agreedEndIso: phase.endIso,
          state: approvedAt ? "done" : begun ? "now" : "next",
          askedAtIso: askedAt?.toISOString() ?? null,
          mailed: askedAt ? mailed(approvalKey(id, phase.id, askedAt)) : null,
          approved: approvedAt ? { by: p?.approvedBy ?? "", crew: found?.crewName ?? null, dayIso: istDate(approvedAt) } : null,
        };
      });
      const nameOf = (phaseId: string | null) => phases.find((p) => p.id === phaseId)?.name ?? content.title.trim();
      return [
        id,
        {
          title: content.title.trim(),
          startedIso: start ? istDate(start) : null,
          phases,
          needs: content.needs.map((n): WorkNeed => {
            const got = seenNeed(marks.filter((m) => m.projectId === id), n.id, received.find((r) => r.projectId === id && r.needId === n.id));
            return { id: n.id, label: n.label.trim(), dateIso: n.dateIso, state: !got ? "open" : got.crewId ? "received" : "sent", note: got?.note ?? "", dayIso: got ? istDate(got.at) : null };
          }),
          updates: posted
            .filter(({ u }) => u.projectId === id && !early(u.at))
            .map(
              ({ u, name, initials }): WorkUpdate => ({
                id: u.id,
                health: u.health,
                phaseId: u.phaseId,
                phase: nameOf(u.phaseId),
                body: u.body,
                movedTo: u.movedTo,
                author: name,
                initials,
                atIso: u.at.toISOString(),
                dayIso: istDate(u.at),
                mailed: mailed(updateKey(u.id)),
              }),
            ),
        },
      ];
    }),
  );
}

/** Where `before` (an audit row's, lib/work/write.ts) says phase `phaseId` ended; undefined when it isn't about it. */
function movedIn(before: Record<string, unknown>, phaseId: string): string | null | undefined {
  const phases = before.phases;
  if (typeof phases !== "object" || phases === null || !(phaseId in phases)) return undefined;
  const was: unknown = Object.entries(phases).find(([id]) => id === phaseId)?.[1];
  return typeof was === "object" && was !== null && "movedTo" in was && typeof was.movedTo === "string" ? was.movedTo : null;
}

type Got = Pick<typeof needReceived.$inferSelect, "crewId" | "note" | "at">;

/** What `before` (an audit row's) says had arrived of need `needId`: null for nothing, undefined when it isn't about it. */
function gotIn(before: Record<string, unknown>, needId: string): Got | null | undefined {
  const needs = before.needs;
  if (typeof needs !== "object" || needs === null || !(needId in needs)) return undefined;
  const was: unknown = Object.entries(needs).find(([id]) => id === needId)?.[1];
  if (typeof was !== "object" || was === null || !("at" in was) || typeof was.at !== "string") return null;
  return { crewId: "crewId" in was && typeof was.crewId === "string" ? was.crewId : null, note: "note" in was && typeof was.note === "string" ? was.note : "", at: new Date(was.at) };
}

/** A need as the client sees it: as it was before the crew's `marks`, the oldest first, but for what they said themselves since, which is newer than the mark before it. */
function seenNeed(marks: { before: Record<string, unknown>; at: Date }[], needId: string, now: Got | undefined): Got | null {
  const mine = marks.flatMap((m) => {
    const was = gotIn(m.before, needId);
    return was === undefined ? [] : [{ was, at: m.at }];
  });
  const [first] = mine;
  if (!first) return now ?? null;
  return mine.reduce((seen, mark, i) => {
    const next = mine[i + 1];
    const then = next ? next.was : (now ?? null);
    return then && then.at > mark.at ? then : seen;
  }, first.was);
}

/** One project's work, or null before it is signed. */
export const readProjectWork = async (db: Reader, projectId: string, settled?: Date): Promise<Work | null> => (await readWork(db, [projectId], settled)).get(projectId) ?? null;
