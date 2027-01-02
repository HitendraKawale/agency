// Everything that happens to the work once a proposal is signed, each as one transaction. The crew: start it, post an
// update, ask for a phase to be approved or record that it was, and say what has arrived. The client: approve a phase or
// say what isn't right, say something is sent, and write to us.
//
// What the crew does can be taken back for 10 seconds by whoever did it (`undoWork`), while nobody has touched the project
// since: its audit row keeps what each phase, need and field was before. The client sees it, and its email goes, only after
// that (lib/work/load.ts, lib/jobs/work.ts).
import { and, desc, eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { activity, audit, client, message, needReceived, phaseProgress, project, workUpdate } from "@/lib/db/schema";
import { isSilent, wake } from "@/lib/chase/wake";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { firstName, istDate } from "@/lib/platform/format";
import { stillAsked } from "@/lib/inbox/load";
import { lastChange, type Editor } from "@/lib/projects/edit";
import { attach, cantSend } from "@/lib/projects/files";
import { personOn } from "@/lib/projects/people";
import { lockProject, moveTo, refused, transact, type Outcome } from "@/lib/projects/transact";
import { initials, type Tx } from "@/lib/requests/save";
import { approvalKey, needKey, readProjectWork, updateKey } from "./load";
import { askedPhase, currentPhase, healthWord, MAX_MESSAGE, MAX_NEED_NOTE, nextPhase, notRight, updateProblem, type Health, type Work, type WorkPhase } from "./plan";

type Project = typeof project.$inferSelect;
type Progress = typeof phaseProgress.$inferInsert;
type Received = typeof needReceived.$inferInsert;

const Day = Schema.NullOr(Schema.String);
/** What an audit row of ours keeps of a phase, a need and the project, to put them back. Moments are ISO strings. */
const PhaseWas = Schema.Struct({ startedAt: Day, movedTo: Day, askedAt: Day, askedBy: Day, approvedAt: Day, approvedBy: Day, approvedCrew: Day });
const NeedWas = Schema.Struct({ crewId: Day, note: Schema.String, at: Schema.String });
const Before = Schema.Struct({
  project: Schema.Struct({ ball: Schema.Literals(["us", "client"]), waitingSince: Day, dueOn: Schema.String, startedAt: Day }),
  phases: Schema.Record(Schema.String, Schema.NullOr(PhaseWas)),
  needs: Schema.Record(Schema.String, Schema.NullOr(NeedWas)),
});
const After = Schema.Struct({ rev: Schema.Number, job: Day, updateId: Schema.NullOr(Schema.Number) });

const iso = (d: Date | null) => d?.toISOString() ?? null;
const date = (s: string | null) => (s === null ? null : new Date(s));

/** Why nothing about this project's work can change now, or null when it can. */
export const stopped = (p: Project): string | null => (p.closedAt ? `${p.id} is closed` : p.pausedAt ? `${p.id} is paused` : null);

export const contactOf = async (tx: Tx, p: Project) => {
  const [c] = await tx.select({ name: client.contactName, email: client.contactEmail }).from(client).where(eq(client.id, p.clientId));
  return { name: c?.name ?? p.name, email: c?.email ?? null };
};

/** Project `id` for a crew member who was looking at `rev`: locked, open and signed. */
async function ours(tx: Tx, id: string, rev: number, now: Date) {
  const p = await lockProject(tx, id);
  if (!p) return refused(`no project ${id}`);
  if (p.rev !== rev) return { kind: "stale" as const, ...(await lastChange(tx, id, now)) };
  const why = stopped(p);
  if (why) return refused(why);
  const work = await readProjectWork(tx, id);
  return work ? { kind: "ours" as const, p, work, contact: await contactOf(tx, p) } : refused(`${id} isn't signed`);
}

/**
 * Project `id` when `email` is on it (its contact or someone they added, lib/projects/people.ts) and it is shared with them,
 * open and signed, with the work as they see it. `contact` is whoever is answering, by their own name. Whoever writes their
 * answer calls `wake` after it.
 */
export async function theirs(tx: Tx, id: string, email: string, now: Date) {
  const p = await lockProject(tx, id);
  if (!p?.sharedAt) return refused(`${id} isn't shared`);
  const person = await personOn(tx, id, email);
  if (!person) return refused(`${id} isn't this client's`);
  const contact = { name: person.name, email: person.email };
  const why = stopped(p);
  // one we paused because they went quiet takes their answer, and starts again with it
  if (why && !(await isSilent(tx, p))) return refused(why);
  const work = await readProjectWork(tx, id, new Date(now.getTime() - UNDO_MS));
  return work ? { kind: "theirs" as const, p, work, contact } : refused(`${id} isn't signed`);
}

export const setPhase = (tx: Tx, projectId: string, phaseId: string, set: Omit<Progress, "projectId" | "phaseId">) =>
  tx.insert(phaseProgress).values({ projectId, phaseId, ...set }).onConflictDoUpdate({ target: [phaseProgress.projectId, phaseProgress.phaseId], set });

const setNeed = (tx: Tx, row: Received) => tx.insert(needReceived).values(row).onConflictDoUpdate({ target: [needReceived.projectId, needReceived.needId], set: { crewId: row.crewId, note: row.note, at: row.at } });

type Did = {
  action: "start work" | "post update" | "ask approval" | "record approval" | "need received" | "need not received";
  text: string;
  quote?: string;
  project?: Partial<Pick<Project, "ball" | "waitingSince" | "dueOn" | "startedAt">>;
  phases?: Record<string, Omit<Progress, "projectId" | "phaseId">>;
  /** null takes it out */
  needs?: Record<string, Omit<Received, "projectId" | "needId"> | null>;
  updateId?: number;
  /** its email, which waits until it can't be taken back */
  job?: { kind: string; key: string; payload: Record<string, unknown> };
};

/** Write what `by` did to `p`: the rows, the project's rev, an activity line, an audit row that can undo it, and its email. */
async function did(tx: Tx, p: Project, by: Editor, now: Date, d: Did): Promise<{ rev: number }> {
  const { phases = {}, needs = {}, job } = d;
  const [progress, received] = await Promise.all([
    tx.select().from(phaseProgress).where(eq(phaseProgress.projectId, p.id)),
    tx.select().from(needReceived).where(eq(needReceived.projectId, p.id)),
  ]);
  const before: typeof Before.Type = {
    project: { ball: p.ball, waitingSince: iso(p.waitingSince), dueOn: p.dueOn, startedAt: iso(p.startedAt) },
    phases: Object.fromEntries(
      Object.keys(phases).map((id) => {
        const was = progress.find((x) => x.phaseId === id);
        return [id, was ? { startedAt: iso(was.startedAt), movedTo: was.movedTo, askedAt: iso(was.askedAt), askedBy: was.askedBy, approvedAt: iso(was.approvedAt), approvedBy: was.approvedBy, approvedCrew: was.approvedCrew } : null];
      }),
    ),
    needs: Object.fromEntries(
      Object.keys(needs).map((id) => {
        const was = received.find((x) => x.needId === id);
        return [id, was ? { crewId: was.crewId, note: was.note, at: was.at.toISOString() } : null];
      }),
    ),
  };
  for (const [id, set] of Object.entries(phases)) await setPhase(tx, p.id, id, set);
  for (const [id, set] of Object.entries(needs)) {
    if (set) await setNeed(tx, { projectId: p.id, needId: id, ...set });
    else await tx.delete(needReceived).where(and(eq(needReceived.projectId, p.id), eq(needReceived.needId, id)));
  }
  const rev = p.rev + 1;
  await tx.update(project).set({ ...d.project, rev }).where(eq(project.id, p.id));
  await tx.insert(activity).values({ projectId: p.id, initials: by.initials, text: d.text, quote: d.quote, at: now });
  const after: typeof After.Type = { rev, job: job?.key ?? null, updateId: d.updateId ?? null };
  await tx.insert(audit).values({ crewId: by.id, projectId: p.id, action: d.action, before, after, at: now });
  if (job) await enqueue(tx, { ...job, runAfter: new Date(now.getTime() + UNDO_MS) });
  return { rev };
}

type Mine = { projectId: string; rev: number; by: Editor; now?: Date };

/** Work begins: the project is Active and its first phase is on. */
export const startWork = Effect.fn("startWork")(function* (input: Mine) {
  const { projectId, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const found = await ours(tx, projectId, rev, now);
    if (found.kind !== "ours") return found;
    const { p, work } = found;
    const [first] = work.phases;
    if (p.startedAt) return refused(`${projectId} has started`);
    if (!first) return refused(`${projectId} has no phases`);
    return {
      kind: "done",
      ...(await did(tx, p, by, now, {
        action: "start work",
        text: `${by.name} started the work, ${first.name} first`,
        project: { startedAt: now, ...moveTo("us", now), dueOn: first.endIso ?? p.dueOn },
        phases: { [first.id]: { startedAt: now } },
      })),
    };
  });
});

/** Tell the client how a phase is going. At risk and Late move its end and are emailed on their own; the rest wait for the digest (lib/jobs/due.ts). */
export const postUpdate = Effect.fn("postUpdate")(function* (input: Mine & { phaseId: string; health: Health; body: string; movedTo: string | null }) {
  const { projectId, rev, by, phaseId, health, movedTo } = input;
  const body = input.body.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number; updateId: number }>> => {
    const found = await ours(tx, projectId, rev, now);
    if (found.kind !== "ours") return found;
    const { p, work, contact } = found;
    const why = updateProblem(work, { phaseId, health, body, movedTo }, istDate(now));
    if (why) return refused(why);
    const phase = work.phases.find((x) => x.id === phaseId);
    const [u] = await tx.insert(workUpdate).values({ projectId, phaseId, health, body, movedTo, crewId: by.id, at: now }).returning({ id: workUpdate.id });
    if (!u) throw new Error("the update insert returned nothing");
    const done = await did(tx, p, by, now, {
      action: "post update",
      text: `${by.name} posted an update on ${phase?.name}, ${healthWord[health].toLowerCase()}`,
      quote: body,
      updateId: u.id,
      ...(movedTo && { phases: { [phaseId]: { movedTo } }, ...(phase?.state === "now" && { project: { dueOn: movedTo } }) }),
      ...(health !== "ontrack" && p.sharedAt && contact.email && { job: { kind: "update", key: updateKey(u.id), payload: { updateId: u.id } } }),
    });
    return { kind: "done", ...done, updateId: u.id };
  });
});

/** Ask the client to approve the phase that is on. The move is theirs until they answer, unless we owe them an answer to something else. */
export const askApproval = Effect.fn("askApproval")(function* (input: Mine & { phaseId: string }) {
  const { projectId, rev, by, phaseId } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const found = await ours(tx, projectId, rev, now);
    if (found.kind !== "ours") return found;
    const { p, work, contact } = found;
    const phase = currentPhase(work);
    if (phase?.id !== phaseId) return refused(`${phaseId} isn't the phase that is on`);
    if (phase.askedAtIso) return refused(`they have been asked about ${phaseId}`);
    if (!p.sharedAt || !contact.email) return refused(`${projectId} isn't shared with anyone who could approve it`);
    const done = await did(tx, p, by, now, {
      action: "ask approval",
      text: `${by.name} asked ${firstName(contact.name)} to approve ${phase.name}`,
      project: (await stillAsked(tx, p, { title: phase.name, at: now })) ? {} : moveTo("client", now),
      phases: { [phaseId]: { askedAt: now, askedBy: by.id } },
      job: { kind: "approval", key: approvalKey(projectId, phaseId, now), payload: { projectId, phaseId, askedAt: now.toISOString() } },
    });
    return { kind: "done", ...done };
  });
});

/** What approving `phase` does: it is done, the next one is on, and the move is ours. */
function approving(p: Project, work: Work, phase: WorkPhase, by: { name: string; crewId: string | null }, now: Date): { project: Partial<Project>; phases: Record<string, Omit<Progress, "projectId" | "phaseId">> } {
  const next = nextPhase(work);
  return {
    project: { ...moveTo("us", now), dueOn: next?.endIso ?? p.dueOn },
    phases: { [phase.id]: { approvedAt: now, approvedBy: by.name, approvedCrew: by.crewId }, ...(next && { [next.id]: { startedAt: now } }) },
  };
}

/** The client said yes some other way, on the phone or in an email, and `by` writes it down. */
export const recordApproval = Effect.fn("recordApproval")(function* (input: Mine & { phaseId: string }) {
  const { projectId, rev, by, phaseId } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const found = await ours(tx, projectId, rev, now);
    if (found.kind !== "ours") return found;
    const { p, work, contact } = found;
    const phase = currentPhase(work);
    if (phase?.id !== phaseId) return refused(`${phaseId} isn't the phase that is on`);
    const done = await did(tx, p, by, now, {
      action: "record approval",
      text: `${by.name} recorded that ${firstName(contact.name)} approved ${phase.name}`,
      ...approving(p, work, phase, { name: contact.name, crewId: by.id }, now),
    });
    return { kind: "done", ...done };
  });
});

/** Say that something the client owes us is here, or that it isn't. When they said it was sent, they get an email that we don't have it. */
export const setNeedReceived = Effect.fn("setNeedReceived")(function* (input: Mine & { needId: string; received: boolean }) {
  const { projectId, rev, by, needId, received } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number; emailed: boolean }>> => {
    const found = await ours(tx, projectId, rev, now);
    if (found.kind !== "ours") return found;
    const { p, work, contact } = found;
    const need = work.needs.find((n) => n.id === needId);
    if (!need) return refused(`${projectId} has no need ${needId}`);
    if (received ? need.state === "received" : need.state === "open") return { kind: "done", rev, emailed: false };
    const emailed = !received && need.state === "sent" && p.sharedAt !== null && contact.email !== null;
    const done = await did(tx, p, by, now, {
      action: received ? "need received" : "need not received",
      text: received ? `${by.name} marked ${need.label} as received` : `${by.name} marked ${need.label} as not received`,
      needs: { [needId]: received ? { crewId: by.id, note: need.note, at: now } : null },
      ...(emailed && { job: { kind: "need", key: needKey(projectId, needId, now), payload: { projectId, needId, crewId: by.id, note: need.note } } }),
    });
    return { kind: "done", ...done, emailed };
  });
});

/** Take back what `by` just did, the change that made the project's rev `rev`. Refused after 10 seconds, or once anyone has changed the project since. */
export const undoWork = Effect.fn("undoWork")(function* (input: Mine) {
  const { projectId, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    if (p.rev !== rev) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };
    const [row] = await tx.select().from(audit).where(and(eq(audit.projectId, projectId), eq(audit.crewId, by.id))).orderBy(desc(audit.id)).limit(1);
    const before = Schema.decodeUnknownExit(Before)(row?.before);
    const after = Schema.decodeUnknownExit(After)(row?.after);
    if (!row || before._tag === "Failure" || after._tag === "Failure" || after.value.rev !== rev) return refused(`rev ${rev} of ${projectId} isn't ${by.id}'s to take back`);
    if (now.getTime() - row.at.getTime() >= UNDO_MS) return refused("they can see it now");
    if (after.value.job && !(await stopJob(tx, after.value.job))) return refused("its email has gone");

    const { project: was, phases, needs } = before.value;
    for (const [id, set] of Object.entries(phases)) {
      if (set) await setPhase(tx, projectId, id, { ...set, startedAt: date(set.startedAt), askedAt: date(set.askedAt), approvedAt: date(set.approvedAt) });
      else await tx.delete(phaseProgress).where(and(eq(phaseProgress.projectId, projectId), eq(phaseProgress.phaseId, id)));
    }
    for (const [id, set] of Object.entries(needs)) {
      if (set) await setNeed(tx, { projectId, needId: id, crewId: set.crewId, note: set.note, at: new Date(set.at) });
      else await tx.delete(needReceived).where(and(eq(needReceived.projectId, projectId), eq(needReceived.needId, id)));
    }
    if (after.value.updateId !== null) await tx.delete(workUpdate).where(eq(workUpdate.id, after.value.updateId));
    await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, row.at), eq(activity.initials, by.initials)));
    await tx.update(project).set({ ball: was.ball, waitingSince: date(was.waitingSince), dueOn: was.dueOn, startedAt: date(was.startedAt), rev: rev + 1 }).where(eq(project.id, projectId));
    await tx.insert(audit).values({ crewId: by.id, projectId, action: `undo ${row.action}`, before: {}, after: { rev: rev + 1 }, at: now });
    return { kind: "done", rev: rev + 1 };
  });
});

/** Send the email of an update, or of the question whether a phase is right, again after it failed. */
export const resendWork = Effect.fn("resendWork")(function* (input: { projectId: string; what: { updateId: number } | { phaseId: string }; by: Editor; now?: Date }) {
  const { projectId, what, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const work = p && (await readProjectWork(tx, projectId));
    if (!work) return refused(`${projectId} isn't signed`);
    const asked = "phaseId" in what ? work.phases.find((x) => x.id === what.phaseId)?.askedAtIso : null;
    const key = "updateId" in what ? (work.updates.some((u) => u.id === what.updateId) ? updateKey(what.updateId) : null) : asked ? approvalKey(projectId, what.phaseId, new Date(asked)) : null;
    if (!key || !(await reviveJob(tx, key, now))) return refused(`${key ?? "that email"} hasn't failed`);
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "resend", before: {}, after: { key }, at: now });
    return { kind: "done" };
  });
});

/* ---- The client ---- */

type Theirs = { projectId: string; email: string; now?: Date };
const cut = (s: string) => (s.length > 280 ? `${s.slice(0, 279)}…` : s);

/** The client approves the phase we asked about, and the next one starts. */
export const approvePhase = Effect.fn("approvePhase")(function* (input: Theirs & { phaseId: string }) {
  const { projectId, email, phaseId } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await theirs(tx, projectId, email, now);
    if (found.kind !== "theirs") return found;
    const { p, work, contact } = found;
    const phase = askedPhase(work);
    if (phase?.id !== phaseId) return refused(`${phaseId} isn't waiting for approval`);
    const { project: set, phases } = approving(p, work, phase, { name: contact.name, crewId: null }, now);
    for (const [id, progress] of Object.entries(phases)) await setPhase(tx, projectId, id, progress);
    await tx.update(project).set({ ...set, rev: p.rev + 1 }).where(eq(project.id, projectId));
    await tx.insert(activity).values({ projectId, initials: initials(contact.name), text: `${firstName(contact.name)} approved ${phase.name}`, at: now });
    await wake(tx, p, contact.name, now);
    return { kind: "done" };
  });
});

type Wrote = { kind?: "message" | "question"; anchor: string | null; body: string; text: string; /** sent with it; ask `cantSend` first */ files?: readonly string[] | undefined; /** they say something is broken */ broken?: boolean | undefined; /** and nobody can use the site */ blocking?: boolean | undefined };

/** A message from the client, in the Inbox, with the move ours. */
export async function wrote(tx: Tx, p: Project, contact: string, m: Wrote, now: Date): Promise<number> {
  const [row] = await tx.insert(message).values({ projectId: p.id, clientName: contact, kind: m.kind ?? "message", anchor: m.anchor, body: m.body, broken: m.broken ?? false, blocking: m.blocking ?? false, at: now }).returning({ id: message.id });
  if (!row) throw new Error("the message insert returned nothing");
  await attach(tx, m.files ?? [], { messageId: row.id });
  await tx.update(project).set({ ...moveTo("us", now), rev: p.rev + 1 }).where(eq(project.id, p.id));
  await tx.insert(activity).values({ projectId: p.id, initials: initials(contact), text: m.text, quote: cut(m.body) || null, at: now });
  await wake(tx, p, contact, now);
  return row.id;
}

/** The client says what isn't right with the phase we asked about. We are no longer waiting for their approval; we ask again when it is fixed. */
export const sendBack = Effect.fn("sendBack")(function* (input: Theirs & { phaseId: string; body: string; files?: readonly string[] }) {
  const { projectId, email, phaseId, files = [] } = input;
  const body = input.body.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if ((!body && !files.length) || body.length > MAX_MESSAGE) return refused(`a message is 1 to ${MAX_MESSAGE} characters`);
    const found = await theirs(tx, projectId, email, now);
    if (found.kind !== "theirs") return found;
    const { p, work, contact } = found;
    const phase = askedPhase(work);
    if (phase?.id !== phaseId) return refused(`${phaseId} isn't waiting for approval`);
    const why = await cantSend(tx, projectId, files, { clientName: contact.name });
    if (why) return refused(why);
    // an approval one of us recorded seconds ago, which they can't see yet: their own word wins
    const recorded = (await readProjectWork(tx, projectId))?.phases.find((x) => x.id === phaseId && x.approved);
    await setPhase(tx, projectId, phaseId, { askedAt: null, askedBy: null, ...(recorded && { approvedAt: null, approvedBy: null, approvedCrew: null }) });
    if (recorded) {
      const next = nextPhase(work);
      if (next) await setPhase(tx, projectId, next.id, { startedAt: null });
      await tx.update(project).set({ dueOn: recorded.endIso ?? p.dueOn }).where(eq(project.id, projectId));
    }
    await wrote(tx, p, contact.name, { anchor: notRight(phase.name), body, text: `${firstName(contact.name)} says something isn't right with ${phase.name}`, files }, now);
    return { kind: "done" };
  });
});

/** The client says something we asked for is sent, with where it is. We check it; whose move the rest is doesn't change. */
export const sendNeed = Effect.fn("sendNeed")(function* (input: Theirs & { needId: string; note: string; files?: readonly string[] }) {
  const { projectId, email, needId, files = [] } = input;
  const note = input.note.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if (note.length > MAX_NEED_NOTE) return refused(`a note is at most ${MAX_NEED_NOTE} characters`);
    const found = await theirs(tx, projectId, email, now);
    if (found.kind !== "theirs") return found;
    const { p, work, contact } = found;
    const need = work.needs.find((n) => n.id === needId);
    if (!need) return refused(`${projectId} has no need ${needId}`);
    if (need.state !== "open") return { kind: "done" };
    const why = await cantSend(tx, projectId, files, { clientName: contact.name });
    if (why) return refused(why);
    // one of us may have marked it as received seconds ago, which they can't see yet: that stays, with their note
    const [marked] = await tx.select({ crewId: needReceived.crewId }).from(needReceived).where(and(eq(needReceived.projectId, projectId), eq(needReceived.needId, needId)));
    await setNeed(tx, { projectId, needId, crewId: marked?.crewId ?? null, note, at: now });
    await attach(tx, files, { needId });
    // the rest may still be with them, but they aren't quiet
    await tx.update(project).set({ ...(p.ball === "client" && moveTo("client", now)), rev: p.rev + 1 }).where(eq(project.id, projectId));
    await tx.insert(activity).values({ projectId, initials: initials(contact.name), text: `${firstName(contact.name)} says ${need.label} is sent`, quote: note || null, at: now });
    await wake(tx, p, contact.name, now);
    return { kind: "done" };
  });
});
