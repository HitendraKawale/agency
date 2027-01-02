// What the project's own pages do that nothing else does: who is on it, the days each of us has, reactions, the site's address,
// a problem that is mended, and what a client writes from anywhere on them. Everything else there is one of the writes the
// other pages use (./press.ts says which).
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { isSilent } from "@/lib/chase/wake";
import { activity, audit, crew, message, project, projectCrew, proposalVersion, reaction, task } from "@/lib/db/schema";
import { webAddress } from "@/lib/handover/handover";
import { stillAsked } from "@/lib/inbox/load";
import { enqueue, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { ABOUT_CONTRACT, CONTRACT } from "@/lib/platform/desk";
import { addDays, firstName, istDate, shortDate } from "@/lib/platform/format";
import { initials, type Tx } from "@/lib/requests/save";
import { MAX_MESSAGE } from "@/lib/work/plan";
import { stopped, wrote } from "@/lib/work/write";
import { inCare } from "./care";
import type { Editor } from "./edit";
import { cantSend } from "./files";
import { personOn } from "./people";
import { stillTheirs } from "./take-back";
import { lockProject, moveTo, refused, transact, type Outcome } from "./transact";

type Mine = { projectId: string; by: Editor; now?: Date };
export const MAX_TASK = 80;
const MAX_TASKS = 200;
export const MAX_FIX_NOTE = 1000;
const brokenKey = (messageId: number) => `broken:${messageId}`;
const fixedKey = (messageId: number) => `fixed:${messageId}`;
/** What they wrote, as a line of the history can carry it. */
const firstLine = (body: string, max: number) => (body.trim().split("\n")[0] ?? "").slice(0, max);
const day = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (iso: string) => day.test(iso) && !Number.isNaN(Date.parse(iso)) && istDate(new Date(`${iso}T12:00:00+05:30`)) === iso;

const log = async (tx: Tx, e: { projectId: string; by: Editor; action: string; text?: string; before?: Record<string, unknown>; after: Record<string, unknown>; at: Date }) => {
  if (e.text) await tx.insert(activity).values({ projectId: e.projectId, initials: e.by.initials, text: e.text, at: e.at });
  await tx.insert(audit).values({ crewId: e.by.id, projectId: e.projectId, action: e.action, before: e.before ?? {}, after: e.after, at: e.at });
};

const working = async (tx: Tx, ids: readonly string[]) => (ids.length ? tx.select({ id: crew.id, name: crew.name }).from(crew).where(and(inArray(crew.id, [...ids]), isNull(crew.removedAt))) : []);

/* ---- Who is on it ---- */

/** Put `team` on the project, whoever leads it first. The lead is the project's owner, which the Pipeline and the Inbox read. */
export const setTeam = Effect.fn("setTeam")(function* (input: Mine & { team: readonly string[] }) {
  const { projectId, by, now = new Date() } = input;
  const team = [...new Set(input.team)];
  return yield* transact(async (tx): Promise<Outcome<{ was: string[]; rev: number }>> => {
    const p = await lockProject(tx, projectId);
    if (!p || p.deletedAt) return refused(`no project ${projectId}`);
    const people = await working(tx, team);
    if (people.length !== team.length) return refused("one of them isn't in the crew");
    const nameOf = (id: string) => people.find((c) => c.id === id)?.name ?? id;
    const rows = await tx.select({ id: projectCrew.crewId, name: crew.name }).from(projectCrew).innerJoin(crew, and(eq(crew.id, projectCrew.crewId), isNull(crew.removedAt))).where(eq(projectCrew.projectId, projectId)).orderBy(asc(projectCrew.at), asc(projectCrew.crewId));
    const [owner] = p.ownerId ? await working(tx, [p.ownerId]) : [];
    const had = [...(owner ? [owner] : []), ...rows.filter((r) => r.id !== owner?.id)];
    const was = had.map((c) => c.id);
    const lead = team[0] ?? null;
    if (was.join() === team.join()) return { kind: "done", was, rev: p.rev };

    await tx.delete(projectCrew).where(eq(projectCrew.projectId, projectId));
    // a moment apart, so they come back in this order
    if (team.length > 1) await tx.insert(projectCrew).values(team.slice(1).map((crewId, i) => ({ projectId, crewId, at: new Date(now.getTime() + i) })));
    const joined = team.filter((id) => !was.includes(id) && id !== lead).map(nameOf);
    const left = had.filter((c) => !team.includes(c.id) && c.id !== p.ownerId).map((c) => c.name);
    const led = lead !== (owner?.id ?? null);
    const lines = [
      ...(led ? [lead === null ? `${by.name} unassigned it` : lead === by.id ? `${by.name} took it` : `${by.name} gave it to ${nameOf(lead)}`] : []),
      ...(joined.length ? [`${by.name} added ${joined.join(" and ")} to the project`] : []),
      ...(left.length ? [`${by.name} took ${left.join(" and ")} off the project`] : []),
    ];
    if (led) await tx.update(project).set({ ownerId: lead, rev: p.rev + 1 }).where(eq(project.id, projectId));
    for (const text of lines) await tx.insert(activity).values({ projectId, initials: by.initials, text, at: now });
    await log(tx, { projectId, by, action: led ? "owner" : "team", before: { ownerId: p.ownerId, team: was }, after: { ownerId: lead, team }, at: now });
    return { kind: "done", was, rev: led ? p.rev + 1 : p.rev };
  });
});

/* ---- The days ---- */

export type TaskFields = { crewId: string; title: string; startIso: string; endIso: string };
export type StoredTask = TaskFields & { id: number };

/** Why a task can't be saved as it is, or null. The form asks too. */
export function taskProblem(t: Pick<TaskFields, "title" | "startIso" | "endIso">): string | null {
  if (!t.title.trim()) return "Say what it is.";
  if (t.title.trim().length > MAX_TASK) return `Keep it to ${MAX_TASK} characters.`;
  if (!isDay(t.startIso) || !isDay(t.endIso)) return "Give it a first and a last day.";
  return t.endIso < t.startIso ? "It ends before it starts." : null;
}

const fieldsOf = (t: typeof task.$inferSelect): StoredTask => ({ id: t.id, crewId: t.crewId, title: t.title, startIso: t.startOn, endIso: t.endOn });
const taskOf = async (tx: Tx, projectId: string, id: number) => (await tx.select().from(task).where(and(eq(task.id, id), eq(task.projectId, projectId))))[0];

/** Add a stretch of days, or make task `id` this, on the calendar again if it had been taken off. `was` is what it was, for Undo. */
export const planTask = Effect.fn("planTask")(function* (input: Mine & { id: number | null; fields: TaskFields }) {
  const { projectId, id, fields, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ id: number; was: StoredTask | null }>> => {
    const why = taskProblem(fields);
    if (why) return refused(why);
    const p = await lockProject(tx, projectId);
    if (!p || p.deletedAt) return refused(`no project ${projectId}`);
    const [who] = await working(tx, [fields.crewId]);
    if (!who) return refused(`${fields.crewId} isn't in the crew`);
    const old = id === null ? undefined : await taskOf(tx, projectId, id);
    if (id !== null && !old) return refused(`${projectId} has no task ${id}`);
    const set = { crewId: who.id, title: fields.title.trim(), startOn: fields.startIso, endOn: fields.endIso };
    const days = fields.startIso === fields.endIso ? shortDate(fields.startIso) : `${shortDate(fields.startIso)} to ${shortDate(fields.endIso)}`;
    if (!old) {
      if ((await tx.select({ id: task.id }).from(task).where(and(eq(task.projectId, projectId), isNull(task.removedAt)))).length >= MAX_TASKS) return refused(`${projectId} has ${MAX_TASKS} tasks`);
      const [row] = await tx.insert(task).values({ projectId, ...set, createdBy: by.id, createdAt: now }).returning({ id: task.id });
      if (!row) throw new Error("the task insert returned nothing");
      await log(tx, { projectId, by, action: "plan work", text: `${by.name} planned ${set.title}, ${days}`, after: { taskId: row.id, ...set }, at: now });
      return { kind: "done", id: row.id, was: null };
    }
    await tx.update(task).set({ ...set, removedAt: null }).where(eq(task.id, old.id));
    await log(tx, { projectId, by, action: "plan work", text: old.removedAt ? `${by.name} put ${set.title} back on the calendar` : `${by.name} changed ${set.title}, ${days}`, before: fieldsOf(old), after: { taskId: old.id, ...set }, at: now });
    return { kind: "done", id: old.id, was: old.removedAt ? null : fieldsOf(old) };
  });
});

/** Dragging the same work again within this long says where it ended up, once. */
const SAME_DRAG_MS = 10 * 60_000;

/** Move a task by `days`, either way. */
export const moveTask = Effect.fn("moveTask")(function* (input: Mine & { id: number; days: number }) {
  const { projectId, id, days, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const old = p && !p.deletedAt ? await taskOf(tx, projectId, id) : undefined;
    if (!old || old.removedAt) return refused(`${projectId} has no task ${id}`);
    if (!Number.isInteger(days) || Math.abs(days) > 366) return refused(`${days} isn't a number of days`);
    if (days === 0) return { kind: "done" };
    const [startIso, endIso] = [addDays(old.startOn, days), addDays(old.endOn, days)];
    const [last] = await tx.select().from(audit).where(eq(audit.projectId, projectId)).orderBy(desc(audit.id)).limit(1);
    if (last?.action === "move work" && last.crewId === by.id && last.after.taskId === id && now.getTime() - last.at.getTime() < SAME_DRAG_MS)
      await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, last.at), eq(activity.initials, by.initials)));
    await tx.update(task).set({ startOn: startIso, endOn: endIso }).where(eq(task.id, id));
    await log(tx, { projectId, by, action: "move work", text: `${by.name} moved ${old.title} to ${shortDate(endIso)}`, before: fieldsOf(old), after: { taskId: id, startOn: startIso, endOn: endIso }, at: now });
    return { kind: "done" };
  });
});

/** Take a task off the calendar. `planTask` with the same id puts it back. */
export const dropTask = Effect.fn("dropTask")(function* (input: Mine & { id: number }) {
  const { projectId, id, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ was: StoredTask }>> => {
    const p = await lockProject(tx, projectId);
    const old = p ? await taskOf(tx, projectId, id) : undefined;
    if (!old || old.removedAt) return refused(`${projectId} has no task ${id}`);
    await tx.update(task).set({ removedAt: now }).where(eq(task.id, id));
    await log(tx, { projectId, by, action: "take off work", text: `${by.name} took ${old.title} off the calendar`, before: fieldsOf(old), after: { taskId: id }, at: now });
    return { kind: "done", was: fieldsOf(old) };
  });
});

/** A task is finished, or isn't after all. */
export const finishTask = Effect.fn("finishTask")(function* (input: Mine & { id: number; on: boolean }) {
  const { projectId, id, on, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ changed: boolean }>> => {
    const p = await lockProject(tx, projectId);
    const old = p && !p.deletedAt ? await taskOf(tx, projectId, id) : undefined;
    if (!old || old.removedAt) return refused(`${projectId} has no task ${id}`);
    if ((old.doneAt !== null) === on) return { kind: "done", changed: false };
    await tx.update(task).set({ doneAt: on ? now : null, doneBy: on ? by.id : null }).where(eq(task.id, id));
    await log(tx, { projectId, by, action: on ? "finish work" : "reopen work", text: on ? `${by.name} finished ${old.title}` : `${by.name} says ${old.title} isn't finished`, before: { doneAt: old.doneAt }, after: { taskId: id }, at: now });
    return { kind: "done", changed: true };
  });
});

/* ---- The site ---- */

/** Where the site can be seen; empty takes it off. */
export const setSiteUrl = Effect.fn("setSiteUrl")(function* (input: Mine & { url: string }) {
  const { projectId, by, now = new Date() } = input;
  const typed = input.url.trim();
  // "tidepool.com" is how people write one
  const url = typed ? webAddress(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(typed) ? typed : `https://${typed}`) : null;
  return yield* transact(async (tx): Promise<Outcome<{ was: string }>> => {
    if (typed && !url) return refused("Paste a link that starts with https://");
    const p = await lockProject(tx, projectId);
    if (!p || p.deletedAt) return refused(`no project ${projectId}`);
    const was = p.siteUrl ?? "";
    if (p.siteUrl === url) return { kind: "done", was };
    await tx.update(project).set({ siteUrl: url }).where(eq(project.id, projectId));
    await log(tx, { projectId, by, action: "site address", text: url ? `${by.name} set the site's address` : `${by.name} took the site's address off`, before: { url: p.siteUrl }, after: { url }, at: now });
    return { kind: "done", was };
  });
});

/** What a client told us is broken is mended, and `note` is what we changed. It answers them, and emails them once it can't be undone. */
export const markFixed = Effect.fn("markFixed")(function* (input: Mine & { messageId: number; note?: string }) {
  const { projectId, messageId, by, now = new Date() } = input;
  const note = (input.note ?? "").trim();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if (note.length > MAX_FIX_NOTE) return refused(`a note is up to ${MAX_FIX_NOTE} characters`);
    const p = await lockProject(tx, projectId);
    const [m] = p ? await tx.select().from(message).where(and(eq(message.id, messageId), eq(message.projectId, projectId))) : [];
    if (!p || !m?.broken) return refused(`${messageId} isn't a problem on ${projectId}`);
    if (m.fixedAt) return { kind: "done" };
    await tx.update(message).set({ fixedAt: now, fixedBy: by.id, fixNote: note }).where(eq(message.id, messageId));
    // it may have been all that kept the move ours, with something else waiting on them
    if (p.ball === "us" && !(await stillAsked(tx, p)) && (await stillTheirs(tx, projectId))) await tx.update(project).set(moveTo("client", now)).where(eq(project.id, projectId));
    const what = firstLine(m.body, 120);
    await log(tx, { projectId, by, action: "fixed", text: `${by.name} fixed ${what ? `“${what}”` : "what they sent"}`, after: { messageId }, at: now });
    if (p.sharedAt) await enqueue(tx, { kind: "fixed", key: fixedKey(messageId), payload: { messageId, projectId }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done" };
  });
});

/** Take that back before they can see it. */
export const undoFixed = Effect.fn("undoFixed")(function* (input: Mine & { messageId: number }) {
  const { projectId, messageId, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const [m] = p ? await tx.select().from(message).where(and(eq(message.id, messageId), eq(message.projectId, projectId))) : [];
    if (!p || !m?.fixedAt || m.fixedBy !== by.id) return refused(`${messageId} isn't ${by.id}'s to take back`);
    if (now.getTime() - m.fixedAt.getTime() >= UNDO_MS) return refused("they can see it now");
    if (p.sharedAt && !(await stopJob(tx, fixedKey(messageId)))) return refused("its email has gone");
    await tx.update(message).set({ fixedAt: null, fixedBy: null, fixNote: "" }).where(eq(message.id, messageId));
    if (p.ball === "client" && p.waitingSince?.getTime() === m.fixedAt.getTime()) await tx.update(project).set(moveTo("us", now)).where(eq(project.id, projectId));
    await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, m.fixedAt), eq(activity.initials, by.initials)));
    await log(tx, { projectId, by, action: "undo fixed", after: { messageId }, at: now });
    return { kind: "done" };
  });
});

/* ---- Reactions ---- */

export const MAX_EMOJI = 16;

/** Put an emoji on a line of the history, or take it off. It emails nobody and changes nothing else. A client reacts by the name they go by. */
export const react = Effect.fn("react")(function* (input: { projectId: string; line: number; emoji: string; on: boolean; from: { crewId: string } | { email: string }; now?: Date }) {
  const { projectId, line, emoji, on, from, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if (emoji.length > MAX_EMOJI || !/\p{Extended_Pictographic}/u.test(emoji)) return refused("that isn't an emoji");
    const [p] = await tx.select({ sharedAt: project.sharedAt }).from(project).where(eq(project.id, projectId));
    const person = "email" in from && p?.sharedAt ? await personOn(tx, projectId, from.email) : null;
    const who = "crewId" in from ? from.crewId : person && `client:${person.name}`;
    if (!p || !who) return refused(`${projectId} isn't theirs`);
    const [l] = await tx.select({ id: activity.id }).from(activity).where(and(eq(activity.id, line), eq(activity.projectId, projectId)));
    if (!l) return refused(`${projectId} has no line ${line}`);
    if (on) await tx.insert(reaction).values({ activityId: line, projectId, emoji, who, at: now }).onConflictDoNothing();
    else await tx.delete(reaction).where(and(eq(reaction.activityId, line), eq(reaction.emoji, emoji), eq(reaction.who, who)));
    return { kind: "done" };
  });
});

/* ---- The client writes ---- */

/** They tried what we mended, and it works. Nothing waits on it, so it moves nothing else. */
export const sayWorks = Effect.fn("sayWorks")(function* (input: { projectId: string; email: string; messageId: number; now?: Date }) {
  const { projectId, email, messageId, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const person = p?.sharedAt ? await personOn(tx, projectId, email) : null;
    const [m] = person ? await tx.select().from(message).where(and(eq(message.id, messageId), eq(message.projectId, projectId))) : [];
    if (!p || !person || !m?.fixedAt) return refused(`${messageId} isn't something we mended on ${projectId}`);
    if (m.checkedAt) return { kind: "done" };
    await tx.update(message).set({ checkedAt: now }).where(eq(message.id, messageId));
    const what = firstLine(m.body, 120);
    await tx.insert(activity).values({ projectId, initials: initials(person.name), text: `${firstName(person.name)} says ${what ? `“${what}”` : "what we fixed"} works now`, at: now });
    return { kind: "done" };
  });
});

/**
 * The client writes to us about a part of the proposal, a phase, a change, or nothing in particular, at any step while it is
 * shared, and after it is closed when it is one we look after (./care.ts). What they say is broken is emailed to us at once.
 * `again` is what we said was mended and isn't: that one is closed, and this is the one that is open.
 */
export const sayToCrew = Effect.fn("sayToCrew")(function* (input: { projectId: string; email: string; about: string | null; body: string; files?: readonly string[]; broken?: boolean; blocking?: boolean; again?: number; now?: Date }) {
  const { projectId, email, about, files = [], again, now = new Date() } = input;
  const broken = input.broken === true || again !== undefined;
  const blocking = broken && input.blocking === true;
  const body = input.body.trim();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if ((!body && !files.length) || body.length > MAX_MESSAGE) return refused(`a message is 1 to ${MAX_MESSAGE} characters`);
    const p = await lockProject(tx, projectId);
    const person = p?.sharedAt ? await personOn(tx, projectId, email) : null;
    if (!p || !person) return refused(`${projectId} isn't shared with them`);
    const why = (stopped(p) && !(await isSilent(tx, p)) && !(await inCare(tx, p)) ? stopped(p) : null) ?? (await cantSend(tx, projectId, files, { clientName: person.name }));
    if (why) return refused(why);
    // what is asked about the proposal is kept as a question about it, so the crew's answer links back to it
    const onContract = about === CONTRACT || about?.startsWith(ABOUT_CONTRACT);
    const [sent] = onContract ? await tx.select({ id: proposalVersion.id }).from(proposalVersion).where(eq(proposalVersion.projectId, projectId)).limit(1) : [];
    const name = firstName(person.name);
    const [was] = again === undefined ? [] : await tx.select().from(message).where(and(eq(message.id, again), eq(message.projectId, projectId)));
    if (again !== undefined && !was?.fixedAt) return refused(`${again} isn't something we mended on ${projectId}`);
    if (was) await tx.update(message).set({ checkedAt: now }).where(eq(message.id, was.id));
    const m = was ? { anchor: firstLine(was.body, 80) || about, text: `${name} says it is still broken` } : sent ? { kind: "question" as const, anchor: about === CONTRACT ? null : (about ?? "").slice(ABOUT_CONTRACT.length), text: `${name} asked about the proposal` } : { anchor: about, text: broken ? `${name} says something is broken` : `${name} wrote about ${about ?? "the project"}` };
    const id = await wrote(tx, p, person.name, { ...m, body, files, broken, blocking }, now);
    if (broken) await enqueue(tx, { kind: "broken", key: brokenKey(id), payload: { messageId: id, projectId, email: person.email }, runAfter: now });
    return { kind: "done" };
  });
});
