// Everything that happens to a change, each as one transaction with its project locked. The crew: write one, send its price,
// take that back for 10 seconds, withdraw it before it is answered, and mark an accepted one done. The client: accept it or
// say not now.
//
// Accepting is what makes it real: the end of the phase that is on moves by its days, the project is worth more, and it can
// be invoiced once (lib/invoices/billable.ts). A price is never edited after it has gone: withdraw it and send another.
import { and, eq, gt, isNull, ne, or } from "drizzle-orm";
import { Effect } from "effect";
import { wake } from "@/lib/chase/wake";
import { Db } from "@/lib/db/db";
import { activity, audit, change, crew, message, project } from "@/lib/db/schema";
import { stillAsked } from "@/lib/inbox/load";
import { replyToClient } from "@/lib/inbox/write";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { firstName, formatRupees } from "@/lib/platform/format";
import { EditRefused, lastChange, type Editor } from "@/lib/projects/edit";
import { stillTheirs, takenBack } from "@/lib/projects/take-back";
import { lockProject, moveTo, refused, transact, type Outcome } from "@/lib/projects/transact";
import { initials, type Tx } from "@/lib/requests/save";
import { readProjectWork } from "@/lib/work/load";
import { currentPhase, MAX_MESSAGE, notRight } from "@/lib/work/plan";
import { cantSend } from "@/lib/projects/files";
import { contactOf, setPhase, stopped, theirs, wrote } from "@/lib/work/write";
import { changeProblem, endMove, fixReply, type ChangeFields } from "./change";
import { changeKey, readSignedLines, readyKey, stateOf } from "./load";

type Project = typeof project.$inferSelect;
type Row = typeof change.$inferSelect;

/** Project `id`, locked, open and signed. */
async function open(tx: Tx, id: string) {
  const p = await lockProject(tx, id);
  if (!p) return refused(`no project ${id}`);
  const why = stopped(p);
  if (why) return refused(why);
  const lines = (await readSignedLines(tx, [id])).get(id);
  return lines ? { kind: "open" as const, p, lines } : refused(`${id} isn't signed`);
}

/** Change `id` and its project, locked, for a crew member who was looking at `rev`. */
async function ours(tx: Tx, id: number, rev: number, now: Date) {
  const [found] = await tx.select({ projectId: change.projectId }).from(change).where(eq(change.id, id));
  if (!found) return refused(`no change ${id}`);
  const on = await open(tx, found.projectId);
  if (on.kind !== "open") return on;
  // read again under the lock: every write to a change takes it
  const [c] = await tx.select().from(change).where(eq(change.id, id));
  if (c?.rev !== rev) return { kind: "stale" as const, ...(await lastChange(tx, found.projectId, now)) };
  return { ...on, kind: "ours" as const, c };
}

const log = async (tx: Tx, e: { projectId: string; by: Editor; action: string; text?: string; before?: Record<string, unknown>; after: Record<string, unknown>; at: Date }) => {
  if (e.text) await tx.insert(activity).values({ projectId: e.projectId, initials: e.by.initials, text: e.text, at: e.at });
  await tx.insert(audit).values({ crewId: e.by.id, projectId: e.projectId, action: e.action, before: e.before ?? {}, after: e.after, at: e.at });
};

const kept = (c: Row) => ({ title: c.title, body: c.body, basis: c.basis, pricePaise: c.pricePaise, days: c.days });

/**
 * Keep a change as a draft, new or an existing one (`of`), and with `send` put its price in front of the client: emailed 10
 * seconds later, with the next move theirs. If it can't be sent nothing is kept either, so the form still has it.
 */
export const saveChange = Effect.fn("saveChange")(function* (input: { projectId: string; of: { id: number; rev: number } | null; messageId: number | null; fields: ChangeFields; send: boolean; by: Editor; now?: Date }) {
  const { projectId, of, messageId, fields, send, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ id: number; rev: number }>> => {
    const why = changeProblem(fields, send);
    if (why) return refused(why);
    const found = of ? await ours(tx, of.id, of.rev, now) : await open(tx, projectId);
    if (found.kind === "refused" || found.kind === "stale") return found;
    const { p, lines } = found;
    const was = "c" in found ? found.c : null;
    if (p.id !== projectId || (was && stateOf(was) !== "draft")) return refused(`change ${of?.id} isn't a draft of ${projectId}`);
    const line = lines.find((l) => l.id === fields.lineId);
    if (!line) return refused(`${fields.lineId} isn't a line of what ${projectId} signed`);
    if (!was && messageId !== null) {
      const [m] = await tx.select({ clientName: message.clientName }).from(message).where(and(eq(message.id, messageId), eq(message.projectId, projectId)));
      if (!m?.clientName) return refused(`${messageId} isn't a message from ${projectId}'s client`);
      // someone else priced the same message
      const [other] = await tx.select({ id: change.id }).from(change).where(and(eq(change.messageId, messageId), isNull(change.withdrawnAt), or(isNull(change.answer), ne(change.answer, "declined")))).limit(1);
      if (other) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };
    }

    const contact = await contactOf(tx, p);
    if (send) {
      // before anything is written, because a refusal keeps what was
      if (!p.sharedAt || !contact.email) return refused(`${projectId} isn't shared with anyone who could answer`);
      // the client answers the email to this address, so there has to be one
      const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
      if (!me?.email) return refused(`${by.id} has no address for the answer to go to`);
    }

    const set = { title: fields.title.trim(), body: fields.body.trim(), basis: line.basis, pricePaise: fields.pricePaise, days: fields.days };
    const rev = was ? was.rev + 1 : 0;
    const [c] = was
      ? await tx.update(change).set({ ...set, rev }).where(eq(change.id, was.id)).returning()
      : await tx.insert(change).values({ projectId, messageId, ...set, createdBy: by.id, createdAt: now }).returning();
    if (!c) throw new Error("the change write returned nothing");
    if (!send) {
      await log(tx, { projectId, by, action: was ? "edit change" : "draft change", text: was ? undefined : `${by.name} drafted a change, ${c.title}, ${formatRupees(c.pricePaise)}`, before: was ? kept(was) : {}, after: { changeId: c.id, ...kept(c) }, at: now });
      return { kind: "done", id: c.id, rev };
    }

    await tx.update(change).set({ pricedAt: now, pricedBy: by.id }).where(eq(change.id, c.id));
    // the move is theirs, unless they have asked something this doesn't answer
    const state = (await stillAsked(tx, p)) ? { ball: p.ball, waitingSince: p.waitingSince } : moveTo("client", now);
    await tx.update(project).set({ ...state, rev: p.rev + 1 }).where(eq(project.id, projectId));
    await log(tx, {
      projectId,
      by,
      action: "send change",
      text: `${by.name} sent ${firstName(contact.name)} a price for ${c.title}, ${formatRupees(c.pricePaise)}`,
      before: { ball: p.ball, waitingSince: p.waitingSince?.toISOString() ?? null },
      after: { changeId: c.id, ...kept(c), ball: state.ball, waitingSince: state.waitingSince?.toISOString() ?? null },
      at: now,
    });
    await enqueue(tx, { kind: "change", key: changeKey(c.id), payload: { changeId: c.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", id: c.id, rev };
  });
});

type Mine = { id: number; rev: number; by: Editor; now?: Date };

/** Whose move it is once the price sent at `pricedAt` is taken back: as before it, or as someone has set it since (nothing). */
async function moveBefore(tx: Tx, p: Project, changeId: number, pricedAt: Date): Promise<Partial<Pick<Project, "ball" | "waitingSince">>> {
  const { ball, waitingSince } = await takenBack(tx, p, { action: "send change", changeId }, pricedAt);
  if (p.ball === "client" && p.waitingSince?.getTime() === pricedAt.getTime()) return { ball, waitingSince };
  // their clock has started again since: they sent something, or said not now to another price. The move is still theirs only
  // while they owe something, or when one of us has said so by hand
  if (p.ball !== "client" || (await stillTheirs(tx, p.id))) return {};
  const [byHand] = await tx.select({ id: audit.id }).from(audit).where(and(eq(audit.projectId, p.id), eq(audit.action, "ball"), gt(audit.at, pricedAt))).limit(1);
  return byHand ? {} : { ball, waitingSince };
}

/** Take back a price `by` sent, before the client can see it: it is a draft again. Whose move it is goes back too, unless someone has set it since. */
export const undoSendChange = Effect.fn("undoSendChange")(function* (input: Mine) {
  const { id, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await ours(tx, id, rev, now);
    if (found.kind !== "ours") return found;
    const { p, c } = found;
    if (stateOf(c) !== "sent" || !c.pricedAt || c.pricedBy !== by.id) return refused(`change ${id} isn't ${by.id}'s to take back`);
    if (now.getTime() - c.pricedAt.getTime() >= UNDO_MS || !(await stopJob(tx, changeKey(id)))) return refused(`change ${id} has gone`);
    await tx.update(change).set({ pricedAt: null, pricedBy: null, rev: rev + 1 }).where(eq(change.id, id));
    await tx.update(project).set({ ...(await moveBefore(tx, p, id, c.pricedAt)), rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.delete(activity).where(and(eq(activity.projectId, p.id), eq(activity.at, c.pricedAt), eq(activity.initials, by.initials)));
    await log(tx, { projectId: p.id, by, action: "undo send change", after: { changeId: id }, at: now });
    return { kind: "done" };
  });
});

/** F: answer the client's last message that it is a fix to promised work, naming the line it is in. A reply like any other, so it can be undone. */
export const answerFix = Effect.fn("answerFix")(function* (input: { projectId: string; lineId: string; after: number | null; by: Editor; now?: Date }) {
  const { projectId, lineId, after, by, now } = input;
  const { use } = yield* Db;
  const line = yield* use(async (db) => (await readSignedLines(db, [projectId])).get(projectId)?.find((l) => l.id === lineId));
  if (!line) return yield* new EditRefused({ reason: `${lineId} isn't a line of what ${projectId} signed` });
  return yield* replyToClient({ projectId, body: fixReply(line), after, by, now });
});

/** Take a price back before it is answered; the client's page says so if they could have seen it. A draft is deleted, since nobody has seen it, and is all that `onlyDraft` allows. */
export const withdrawChange = Effect.fn("withdrawChange")(function* (input: Mine & { onlyDraft?: boolean }) {
  const { id, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await ours(tx, id, rev, now);
    if (found.kind !== "ours") return found;
    const { p, c } = found;
    const state = stateOf(c);
    if (state === "draft") {
      await tx.delete(change).where(eq(change.id, id));
      await log(tx, { projectId: p.id, by, action: "delete change", text: `${by.name} deleted the draft change, ${c.title}`, before: { changeId: id, ...kept(c) }, after: { changeId: id }, at: now });
      return { kind: "done" };
    }
    if (state !== "sent" || input.onlyDraft) return refused(`change ${id} is ${state}`);
    // an email that hasn't gone yet never does: the job reads the change first
    await tx.update(change).set({ withdrawnAt: now, rev: rev + 1 }).where(eq(change.id, id));
    // one they never saw doesn't start their clock again either
    const unseen = c.pricedAt && now.getTime() - c.pricedAt.getTime() < UNDO_MS ? await moveBefore(tx, p, id, c.pricedAt) : {};
    const move = unseen.ball ? unseen : p.ball === "client" && !(await stillTheirs(tx, p.id)) ? moveTo("us", now) : {};
    await tx.update(project).set({ ...move, rev: p.rev + 1 }).where(eq(project.id, p.id));
    await log(tx, { projectId: p.id, by, action: "withdraw change", text: `${by.name} withdrew ${c.title}`, after: { changeId: id }, at: now });
    return { kind: "done" };
  });
});

/** Say an accepted change is done, or that it isn't after all. */
export const setChangeDone = Effect.fn("setChangeDone")(function* (input: Mine & { done: boolean }) {
  const { id, rev, by, done } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const found = await ours(tx, id, rev, now);
    if (found.kind !== "ours") return found;
    const { p, c } = found;
    // nothing outside the proposal is worked on before they accept it
    if (stateOf(c) !== (done ? "accepted" : "done")) return refused(`change ${id} is ${stateOf(c)}`);
    await tx.update(change).set({ doneAt: done ? now : null, doneBy: null, ...(!done && { readyAt: null, readyBy: null }), rev: rev + 1 }).where(eq(change.id, id));
    // what they were asked to try is settled, so the move isn't theirs for it any more
    if (c.readyAt && p.ball === "client" && !(await stillTheirs(tx, p.id))) await tx.update(project).set({ ...moveTo("us", now), rev: p.rev + 1 }).where(eq(project.id, p.id));
    await log(tx, { projectId: p.id, by, action: done ? "change done" : "change not done", text: done ? `${by.name} finished ${c.title}` : `${by.name} marked ${c.title} as not done`, after: { changeId: id }, at: now });
    return { kind: "done", rev: rev + 1 };
  });
});

/** Say an accepted change is built and ask the client to try it, by email 10 seconds later. Their yes is what finishes it (`approveChange`). */
export const setChangeReady = Effect.fn("setChangeReady")(function* (input: Mine) {
  const { id, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const found = await ours(tx, id, rev, now);
    if (found.kind !== "ours") return found;
    const { p, c } = found;
    if (stateOf(c) !== "accepted") return refused(`change ${id} is ${stateOf(c)}`);
    if (c.readyAt) return refused(`they have been asked to try change ${id}`);
    const contact = await contactOf(tx, p);
    if (!p.sharedAt || !contact.email) return refused(`${p.id} isn't shared with anyone who could try it`);
    await tx.update(change).set({ readyAt: now, readyBy: by.id, rev: rev + 1 }).where(eq(change.id, id));
    await tx.update(project).set({ ...(!(await stillAsked(tx, p)) && moveTo("client", now)), rev: p.rev + 1 }).where(eq(project.id, p.id));
    await log(tx, { projectId: p.id, by, action: "change ready", text: `${by.name} asked ${firstName(contact.name)} to try ${c.title}`, before: { ball: p.ball, waitingSince: p.waitingSince?.toISOString() ?? null }, after: { changeId: id }, at: now });
    await enqueue(tx, { kind: "ready", key: readyKey(id, now), payload: { changeId: id, projectId: p.id, readyAt: now.toISOString() }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", rev: rev + 1 };
  });
});

/** Take that back before the client can see it. The move goes back too, unless someone has set it since. */
export const undoChangeReady = Effect.fn("undoChangeReady")(function* (input: Mine) {
  const { id, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await ours(tx, id, rev, now);
    if (found.kind !== "ours") return found;
    const { p, c } = found;
    if (!c.readyAt || c.readyBy !== by.id || c.doneAt) return refused(`change ${id} isn't ${by.id}'s to take back`);
    if (now.getTime() - c.readyAt.getTime() >= UNDO_MS || !(await stopJob(tx, readyKey(id, c.readyAt)))) return refused(`they can see that change ${id} is ready`);
    const [row] = await tx.select({ before: audit.before }).from(audit).where(and(eq(audit.projectId, p.id), eq(audit.action, "change ready"), eq(audit.at, c.readyAt)));
    const since = row?.before.waitingSince;
    const move = p.ball === "client" && p.waitingSince?.getTime() === c.readyAt.getTime() ? (row?.before.ball === "client" ? { ball: "client" as const, waitingSince: typeof since === "string" ? new Date(since) : now } : moveTo("us", now)) : {};
    await tx.update(change).set({ readyAt: null, readyBy: null, rev: rev + 1 }).where(eq(change.id, id));
    await tx.update(project).set({ ...move, rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.delete(activity).where(and(eq(activity.projectId, p.id), eq(activity.at, c.readyAt), eq(activity.initials, by.initials)));
    await log(tx, { projectId: p.id, by, action: "undo change ready", after: { changeId: id }, at: now });
    return { kind: "done" };
  });
});

/** Send its email again after it failed: the one with its price, or the one that says it can be tried. */
export const resendChange = Effect.fn("resendChange")(function* (input: Mine) {
  const { id, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await ours(tx, id, rev, now);
    if (found.kind !== "ours") return found;
    const { c } = found;
    const key = stateOf(c) === "sent" ? changeKey(id) : stateOf(c) === "accepted" && c.readyAt ? readyKey(id, c.readyAt) : null;
    if (!key || !(await reviveJob(tx, key, now))) return refused(`change ${id}'s email hasn't failed`);
    await log(tx, { projectId: found.p.id, by, action: "resend change", after: { changeId: id }, at: now });
    return { kind: "done" };
  });
});

/**
 * The client answers a price. `toIso` is the end date their page showed, since that is part of what they agree to: if it has
 * moved since, nothing is written and they are asked to look again.
 */
export const answerChange = Effect.fn("answerChange")(function* (input: { projectId: string; email: string; id: number; accept: boolean; toIso: string | null; now?: Date }) {
  const { projectId, email, id, accept, toIso } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await theirs(tx, projectId, email, now);
    if (found.kind !== "theirs") return found;
    const { p, contact } = found;
    const [c] = await tx.select().from(change).where(and(eq(change.id, id), eq(change.projectId, projectId)));
    if (!c?.pricedAt || stateOf(c) !== "sent" || now.getTime() - c.pricedAt.getTime() < UNDO_MS) return refused(`change ${id} isn't waiting for an answer`);
    const work = await readProjectWork(tx, projectId);
    if (!work) return refused(`${projectId} isn't signed`);
    const move = endMove(work, c.days);
    if (accept && (move?.toIso ?? null) !== toIso) return { kind: "stale", by: null, secondsAgo: null };

    await tx.update(change).set({ answer: accept ? "accepted" : "declined", answeredAt: now, answeredBy: contact.name, rev: c.rev + 1 }).where(eq(change.id, id));
    if (accept && move) await setPhase(tx, projectId, move.phaseId, { movedTo: move.toIso });
    const ball = !accept && (await stillTheirs(tx, p.id)) ? "client" : "us";
    await tx
      .update(project)
      .set({ ...moveTo(ball, now), ...(accept && { valuePaise: (p.valuePaise ?? 0) + c.pricePaise }), ...(accept && move && currentPhase(work)?.id === move.phaseId && { dueOn: move.toIso }), rev: p.rev + 1 })
      .where(eq(project.id, projectId));
    await tx.insert(activity).values({ projectId, initials: initials(contact.name), text: accept ? `${firstName(contact.name)} accepted ${c.title}, ${formatRupees(c.pricePaise)}` : `${firstName(contact.name)} said not now to ${c.title}`, at: now });
    await wake(tx, p, contact.name, now);
    return { kind: "done" };
  });
});

/** Change `id` of a project `email` is on, when they have been asked to try it and can see that they have. */
async function toTry(tx: Tx, projectId: string, email: string, id: number, now: Date) {
  const found = await theirs(tx, projectId, email, now);
  if (found.kind !== "theirs") return found;
  const [c] = await tx.select().from(change).where(and(eq(change.id, id), eq(change.projectId, projectId)));
  if (!c?.readyAt || stateOf(c) !== "accepted" || now.getTime() - c.readyAt.getTime() < UNDO_MS) return refused(`change ${id} isn't waiting for them to try it`);
  return { ...found, kind: "trying" as const, c };
}

/** The client tried it and it is right, which finishes it. */
export const approveChange = Effect.fn("approveChange")(function* (input: { projectId: string; email: string; id: number; now?: Date }) {
  const { projectId, email, id } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await toTry(tx, projectId, email, id, now);
    if (found.kind !== "trying") return found;
    const { p, c, contact } = found;
    await tx.update(change).set({ doneAt: now, doneBy: contact.name, rev: c.rev + 1 }).where(eq(change.id, id));
    await tx.update(project).set({ ...moveTo((await stillTheirs(tx, p.id)) ? "client" : "us", now), rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.insert(activity).values({ projectId, initials: initials(contact.name), text: `${firstName(contact.name)} said ${c.title} is right`, at: now });
    await wake(tx, p, contact.name, now);
    return { kind: "done" };
  });
});

/** The client tried it and something isn't right: it is ours again, with what they said in the Inbox. */
export const sendBackChange = Effect.fn("sendBackChange")(function* (input: { projectId: string; email: string; id: number; body: string; files?: readonly string[]; now?: Date }) {
  const { projectId, email, id, files = [] } = input;
  const body = input.body.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if ((!body && !files.length) || body.length > MAX_MESSAGE) return refused(`a message is 1 to ${MAX_MESSAGE} characters`);
    const found = await toTry(tx, projectId, email, id, now);
    if (found.kind !== "trying") return found;
    const { p, c, contact } = found;
    const why = await cantSend(tx, projectId, files, { clientName: contact.name });
    if (why) return refused(why);
    await tx.update(change).set({ readyAt: null, readyBy: null, rev: c.rev + 1 }).where(eq(change.id, id));
    await wrote(tx, p, contact.name, { anchor: notRight(c.title), body, files, text: `${firstName(contact.name)} says something isn't right with ${c.title}` }, now);
    return { kind: "done" };
  });
});
