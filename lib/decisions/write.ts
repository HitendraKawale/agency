// Writing decisions down, each as one transaction with its audit row. While it is open its author or an admin edits it.
// Once decided it stays as it was decided: a newer one replaces it, or it is opened again.
//
// Replacing links the old one to a new open one (`replaced_by`), and the old one stays in force until the new one is
// decided. Opening the new one again puts the old one back.
//
// The audit rows carry the decision and its project in `after`, not in `project_id`: that column is how a Pipeline edit
// finds who changed the project last (lib/projects/edit.ts), and a decision doesn't change it.
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { Effect } from "effect";
import { activity, audit, crew, decision, decisionComment, project } from "@/lib/db/schema";
import type { Editor } from "@/lib/projects/edit";
import { refused, secondsSince, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { LIMITS, mayChange, wordsFor, type Words } from "./decision";

type Row = typeof decision.$inferSelect;
const lock = async (tx: Tx, id: number): Promise<Row | null> => (await tx.select().from(decision).where(eq(decision.id, id)).for("update"))[0] ?? null;

const log = (tx: Tx, by: Editor, d: { id: number; projectId: string | null }, action: string, before: Record<string, unknown>, after: Record<string, unknown>, at: Date) =>
  tx.insert(audit).values({ crewId: by.id, projectId: null, action, before, after: { decisionId: d.id, about: d.projectId, ...after }, at });

/** A decision about a project shows in that project's activity, which only the crew sees. */
const tell = async (tx: Tx, by: Editor, d: { projectId: string | null }, text: string, at: Date) => {
  if (d.projectId) await tx.insert(activity).values({ projectId: d.projectId, initials: by.initials, text, at });
};

/** Whether `by` may change `d` now, from their crew row and not from what the page thought. */
async function mayNow(tx: Tx, by: Editor, d: Row) {
  const [me] = await tx.select({ id: crew.id, role: crew.role, can: crew.can }).from(crew).where(and(eq(crew.id, by.id), isNull(crew.removedAt)));
  if (!me) return false;
  const [theirs] = await tx.select({ id: audit.id }).from(audit).where(and(eq(audit.action, "edit decision"), sql`${audit.after} ->> 'decisionId' = ${String(d.id)}`, ne(audit.crewId, d.crewId))).limit(1);
  const author = { id: d.crewId };
  return mayChange({ author, stripped: wordsFor({ ...d, author, edited: theirs !== undefined }, me).stripped }, me);
}

/** The decision for a change made at `rev`: locked, theirs to change, and still as they saw it. */
async function open(tx: Tx, input: { id: number; rev: number; by: Editor }, now: Date): Promise<{ kind: "ok"; d: Row } | Exclude<Outcome<object>, { kind: "done" }>> {
  const d = await lock(tx, input.id);
  if (!d) return refused(`no decision ${input.id}`);
  if (!(await mayNow(tx, input.by, d))) return refused(`decision ${input.id} is not ${input.by.id}'s to change`);
  if (d.rev === input.rev) return { kind: "ok", d };
  const [last] = await tx
    .select({ by: crew.name, at: audit.at })
    .from(audit)
    .innerJoin(crew, eq(crew.id, audit.crewId))
    .where(and(sql`${audit.after} ->> 'decisionId' = ${String(d.id)}`, sql`${audit.action} <> 'comment on decision'`))
    .orderBy(desc(audit.id))
    .limit(1);
  return { kind: "stale", by: last?.by ?? null, secondsAgo: last ? secondsSince(last.at, now) : null };
}

const tidy = (w: Words): Words => ({ title: w.title.replace(/\s+/g, " ").trim(), context: w.context.trim(), decided: w.decided.trim(), consequences: w.consequences.trim() });
const fits = (w: Words) => w.title !== "" && (["title", "context", "decided", "consequences"] as const).every((k) => w[k].length <= LIMITS[k]);
const known = async (tx: Tx, projectId: string | null) => projectId === null || (await tx.select({ id: project.id }).from(project).where(eq(project.id, projectId))).length > 0;

/** Write one down, open. With `replaces`, it is the newer version of that decided one. */
export const addDecision = Effect.fn("addDecision")(function* (input: { words: Words; projectId: string | null; replaces?: { id: number; rev: number }; by: Editor; now?: Date }) {
  const { projectId, replaces, by, now = new Date() } = input;
  const words = tidy(input.words);
  return yield* transact(async (tx): Promise<Outcome<{ id: number }>> => {
    if (!fits(words)) return refused("a decision needs a title, and each part has a limit");
    if (!(await known(tx, projectId))) return refused(`no project ${projectId}`);
    const old = replaces ? await open(tx, { ...replaces, by }, now) : null;
    if (old && old.kind !== "ok") return old;
    if (old && (old.d.state !== "decided" || old.d.replacedBy !== null)) return refused(`decision ${old.d.id} can't be replaced`);

    const [d] = await tx.insert(decision).values({ ...words, projectId, crewId: by.id, at: now }).returning({ id: decision.id });
    if (!d) throw new Error("the decision insert returned nothing");
    await log(tx, by, { id: d.id, projectId }, "add decision", {}, words, now);
    if (old) {
      await tx.update(decision).set({ replacedBy: d.id, rev: old.d.rev + 1 }).where(eq(decision.id, old.d.id));
      await log(tx, by, old.d, "replace decision", {}, { replacedBy: d.id }, now);
    }
    await tell(tx, by, { projectId }, `${by.name} opened a decision: ${words.title}`, now);
    return { kind: "done", id: d.id };
  });
});

/** Change an open one's words, or what it is about. */
export const editDecision = Effect.fn("editDecision")(function* (input: { id: number; rev: number; words: Words; projectId: string | null; by: Editor; now?: Date }) {
  const { projectId, by, now = new Date() } = input;
  const words = tidy(input.words);
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const at = await open(tx, input, now);
    if (at.kind !== "ok") return at;
    const { d } = at;
    if (d.state !== "open") return refused(`decision ${d.id} is ${d.state}`);
    if (!fits(words)) return refused("a decision needs a title, and each part has a limit");
    if (!(await known(tx, projectId))) return refused(`no project ${projectId}`);
    const before = { title: d.title, context: d.context, decided: d.decided, consequences: d.consequences, projectId: d.projectId };
    const after = { ...words, projectId };
    if (d.projectId === projectId && (["title", "context", "decided", "consequences"] as const).every((k) => d[k] === words[k])) return { kind: "done", rev: d.rev };
    await tx.update(decision).set({ ...after, rev: d.rev + 1 }).where(eq(decision.id, d.id));
    await log(tx, by, { id: d.id, projectId }, "edit decision", before, after, now);
    return { kind: "done", rev: d.rev + 1 };
  });
});

/** Settle it. It has to say what was decided. Whatever it was written to replace is replaced from now. */
export const decide = Effect.fn("decide")(function* (input: { id: number; rev: number; by: Editor; now?: Date }) {
  const { by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const at = await open(tx, input, now);
    if (at.kind !== "ok") return at;
    const { d } = at;
    if (d.state !== "open") return refused(`decision ${d.id} is ${d.state}`);
    if (!d.decided) return refused(`decision ${d.id} doesn't say what was decided`);
    await tx.update(decision).set({ state: "decided", decidedAt: now, rev: d.rev + 1 }).where(eq(decision.id, d.id));
    await tx.update(decision).set({ state: "replaced", rev: sql`${decision.rev} + 1` }).where(eq(decision.replacedBy, d.id));
    await log(tx, by, d, "decide", { state: "open" }, { state: "decided" }, now);
    await tell(tx, by, d, `${by.name} decided: ${d.title}`, now);
    return { kind: "done", rev: d.rev + 1 };
  });
});

/** Open a decided one again, unless a newer one has been started. What it had replaced is in force again. */
export const reopenDecision = Effect.fn("reopenDecision")(function* (input: { id: number; rev: number; by: Editor; now?: Date }) {
  const { by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const at = await open(tx, input, now);
    if (at.kind !== "ok") return at;
    const { d } = at;
    if (d.state !== "decided" || d.replacedBy !== null) return refused(`decision ${d.id} can't be opened again`);
    await tx.update(decision).set({ state: "open", decidedAt: null, rev: d.rev + 1 }).where(eq(decision.id, d.id));
    await tx.update(decision).set({ state: "decided", rev: sql`${decision.rev} + 1` }).where(eq(decision.replacedBy, d.id));
    await log(tx, by, d, "reopen decision", { state: "decided", decidedAt: d.decidedAt?.toISOString() ?? null }, { state: "open" }, now);
    await tell(tx, by, d, `${by.name} opened a decision again: ${d.title}`, now);
    return { kind: "done", rev: d.rev + 1 };
  });
});

/** Say something about it. Anyone in the crew may, whatever its state. */
export const commentOnDecision = Effect.fn("commentOnDecision")(function* (input: { id: number; body: string; by: Editor; now?: Date }) {
  const { id, by, now = new Date() } = input;
  const body = input.body.trim();
  return yield* transact(async (tx): Promise<Outcome<{ commentId: number }>> => {
    if (!body || body.length > LIMITS.comment) return refused(`a comment is 1 to ${LIMITS.comment} characters`);
    const [d] = await tx.select({ id: decision.id, projectId: decision.projectId }).from(decision).where(eq(decision.id, id));
    if (!d) return refused(`no decision ${id}`);
    const [c] = await tx.insert(decisionComment).values({ decisionId: id, crewId: by.id, body, at: now }).returning({ id: decisionComment.id });
    if (!c) throw new Error("the comment insert returned nothing");
    await log(tx, by, d, "comment on decision", {}, { commentId: c.id }, now);
    return { kind: "done", commentId: c.id };
  });
});
