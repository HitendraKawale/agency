// Erasing a deleted project for good: every row that is only about it, and its client too when this was all we had of them.
// It can't be undone, so it takes three things: an admin (app/(platform)/admin/projects/actions.ts), a project that is already
// in Deleted, and no issued invoice, whose number has to stay. What is left is one audit row saying who did it and to what.
import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { acceptance, activity, attachment, audit, billing, change, client, costLine, decision, deliverable, handover, invoice, message, needReceived, note, outbox, paymentClaim, phaseProgress, project, projectCrew, projectDoc, projectLink, projectPerson, proposal, proposalVersion, reaction, referralCut, referrer, request, task, workUpdate } from "@/lib/db/schema";
import { lockClients } from "@/lib/referrals/credit";
import { hasIssued, ISSUED, type Editor } from "./edit";
import { lockProject, refused, transact, type Outcome } from "./transact";

export const NOT_DELETED = "Delete it first. It can be erased from Deleted.";
export const SENDING = "An email about it is going out. Try again in a minute.";

export const eraseProject = Effect.fn("eraseProject")(function* (input: { projectId: string; by: Editor; now?: Date }) {
  const { projectId: id, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ clientErased: boolean }>> => {
    const [seen] = await tx.select({ clientId: project.clientId }).from(project).where(eq(project.id, id));
    // their other projects are locked in the order everything else locks them
    if (seen) await lockClients(tx, [seen.clientId]);
    const p = await lockProject(tx, id);
    if (!p) return refused("It's been erased already.");
    if (!p.deletedAt) return refused(NOT_DELETED);
    if (await hasIssued(tx, id)) return refused(ISSUED);

    const ids = async (table: typeof message | typeof proposalVersion | typeof change | typeof request) => (await tx.select({ id: table.id }).from(table).where(eq(table.projectId, id))).map((r) => r.id);
    const keys = [
      ...(await ids(message)).map((x) => `reply:${x}`),
      ...(await ids(proposalVersion)).map((x) => `proposal:${x}`),
      ...(await ids(change)).map((x) => `change:${x}`),
      ...(await ids(request)).flatMap((x) => [`choose:${x}`, `received:${x}`]),
    ];
    const unsent = and(isNull(outbox.doneAt), or(sql`${outbox.payload}->>'projectId' = ${id}`, keys.length ? inArray(outbox.key, keys) : undefined));
    const jobs = await tx.select({ lockedUntil: outbox.lockedUntil }).from(outbox).where(unsent).for("update");
    if (jobs.some((j) => j.lockedUntil && j.lockedUntil > now)) return refused(SENDING);
    await tx.delete(outbox).where(unsent);

    // a decision is ours and outlives it
    await tx.update(decision).set({ projectId: null }).where(eq(decision.projectId, id));
    // what points at something else of the project goes before it: a change and a file at its message, a resource at its file, a signature at its version
    for (const table of [change, projectLink, attachment, projectDoc, reaction, paymentClaim, task, projectCrew, acceptance, proposalVersion, proposal, invoice, message, request, note, activity, audit, projectPerson, phaseProgress, needReceived, workUpdate, costLine, deliverable, handover, referralCut])
      await tx.delete(table).where(eq(table.projectId, id));
    await tx.delete(project).where(eq(project.id, id));

    const [other] = await tx.select({ id: project.id }).from(project).where(and(eq(project.clientId, p.clientId), ne(project.id, id))).limit(1);
    const [refers] = await tx.select({ id: referrer.id }).from(referrer).where(eq(referrer.clientId, p.clientId)).limit(1);
    const clientErased = !other && !refers;
    if (clientErased) {
      await tx.delete(billing).where(eq(billing.clientId, p.clientId));
      await tx.delete(client).where(eq(client.id, p.clientId));
    }
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "erase project", before: { projectId: id, name: p.name }, after: { clientErased }, at: now });
    return { kind: "done", clientErased };
  });
});
