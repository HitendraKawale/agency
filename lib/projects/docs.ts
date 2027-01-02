// A project's documents (table `project_doc`): what the crew writes down about it, listed with its resources. The words are
// markdown, kept as they are written. They are the crew's, and no client page reads them. A document saves itself as it is
// written, so a save names the rev it was made on and loses to whoever saved first.
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { withoutTypedAmounts } from "@/lib/crew/access";
import { Db } from "@/lib/db/db";
import { attachment, audit, crew, projectDoc } from "@/lib/db/schema";
import type { Editor } from "./edit";
import { MAX_DOC, MAX_DOC_TITLE } from "./doc-text";
import { lockProject, refused, secondsSince, transact, type Outcome } from "./transact";

const MAX_DOCS = 200;
type Mine = { by: Editor; now?: Date };

/** The files of ours a document shows, by their address in it. */
const filesIn = (body: string) => [...new Set([...body.matchAll(/\/files\/([0-9a-f]{8}-[0-9a-f-]{27})/g)].map((m) => m[1]!))];

const tooLong = (d: { title: string; body: string }) => (d.title.length > MAX_DOC_TITLE ? `a title is up to ${MAX_DOC_TITLE} characters` : d.body.length > MAX_DOC ? `a document is up to ${MAX_DOC} characters` : null);

export const createDoc = Effect.fn("createDoc")(function* (input: Mine & { projectId: string; title: string; body: string }) {
  const { projectId, title, body, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ id: number }>> => {
    const why = tooLong({ title, body });
    if (why) return refused(why);
    const p = await lockProject(tx, projectId);
    if (!p || p.deletedAt) return refused(`no project ${projectId}`);
    const [held] = await tx.select({ n: count() }).from(projectDoc).where(and(eq(projectDoc.projectId, projectId), isNull(projectDoc.removedAt)));
    if ((held?.n ?? 0) >= MAX_DOCS) return refused(`${projectId} has ${MAX_DOCS} documents`);
    const [row] = await tx.insert(projectDoc).values({ projectId, title: title.trim(), body, createdBy: by.id, createdAt: now, updatedBy: by.id, updatedAt: now }).returning({ id: projectDoc.id });
    if (!row) throw new Error("the document insert returned nothing");
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "write document", before: {}, after: { docId: row.id }, at: now });
    return { kind: "done", id: row.id };
  });
});

export const saveDoc = Effect.fn("saveDoc")(function* (input: Mine & { id: number; rev: number; title: string; body: string; /** whoever saves may see prices */ priced?: boolean }) {
  const { id, rev, title, body, priced = true, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const why = tooLong({ title, body });
    if (why) return refused(why);
    const [d] = await tx.select().from(projectDoc).where(eq(projectDoc.id, id)).for("update");
    if (!d || d.removedAt) return refused(`no document ${id}`);
    if (d.rev !== rev) {
      const [who] = await tx.select({ name: crew.name }).from(crew).where(eq(crew.id, d.updatedBy));
      return { kind: "stale", by: who?.name ?? null, secondsAgo: secondsSince(d.updatedAt, now) };
    }
    // they were shown it without the amounts, so their copy would lose them for everyone
    if (!priced && [d.title, d.body].some((t) => withoutTypedAmounts(t) !== t)) return refused("it has prices in it");
    await tx.update(projectDoc).set({ title: title.trim(), body, updatedBy: by.id, updatedAt: now, rev: rev + 1 }).where(eq(projectDoc.id, id));
    // what it shows stays as long as it does, and isn't an upload nobody sent (./files.ts)
    const files = filesIn(body);
    if (files.length) await tx.update(attachment).set({ docId: id }).where(and(inArray(attachment.id, files), eq(attachment.projectId, d.projectId), isNull(attachment.docId)));
    return { kind: "done", rev: rev + 1 };
  });
});

/** Take one off, or put it back. */
export const setDocRemoved = Effect.fn("setDocRemoved")(function* (input: Mine & { id: number; removed: boolean }) {
  const { id, removed, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [d] = await tx.select().from(projectDoc).where(eq(projectDoc.id, id)).for("update");
    if (!d) return refused(`no document ${id}`);
    if ((d.removedAt !== null) === removed) return { kind: "done" };
    await tx.update(projectDoc).set({ removedAt: removed ? now : null }).where(eq(projectDoc.id, id));
    await tx.insert(audit).values({ crewId: by.id, projectId: d.projectId, action: removed ? "take off document" : "put back document", before: {}, after: { docId: id }, at: now });
    return { kind: "done" };
  });
});

/** Document `id` of project `projectId`, or null when it isn't there. */
export const loadDoc = Effect.fn("loadDoc")(function* (projectId: string, id: number) {
  const { use } = yield* Db;
  const [row] = yield* use((db) =>
    db
      .select({ id: projectDoc.id, title: projectDoc.title, body: projectDoc.body, rev: projectDoc.rev, updatedBy: projectDoc.updatedBy, updatedAt: projectDoc.updatedAt })
      .from(projectDoc)
      .where(and(eq(projectDoc.id, id), eq(projectDoc.projectId, projectId), isNull(projectDoc.removedAt))),
  );
  return row ?? null;
});
