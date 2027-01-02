// A project's resources: links to where the work is kept, and files of ours that go with it (table `project_link`). They are
// the crew's, and no client page reads them. A file is uploaded first, like one for a message (./files.ts), and can still be
// sent to the client from here.
import { and, count, eq, isNotNull, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { attachment, audit, projectLink } from "@/lib/db/schema";
import { webAddress } from "@/lib/handover/handover";
import type { Editor } from "./edit";
import { MAX_LABEL } from "./link-name";
import { lockProject, refused, transact, type Outcome } from "./transact";

const MAX_LINKS = 200;
type Mine = { projectId: string; by: Editor; now?: Date };

/**
 * Keep a link or a file, or give resource `id` this name, putting it back when it had been taken off. `was` is null for what
 * wasn't there, and "same" when it already was: there is nothing to undo.
 */
export const keepLink = Effect.fn("keepLink")(function* (input: Mine & { id: number | null; label: string; url: string | null; fileId: string | null }) {
  const { projectId, id, fileId, by, now = new Date() } = input;
  const label = input.label.trim();
  return yield* transact(async (tx): Promise<Outcome<{ id: number; was: { label: string } | "same" | null }>> => {
    if (!label || label.length > MAX_LABEL) return refused(`a name is 1 to ${MAX_LABEL} characters`);
    const p = await lockProject(tx, projectId);
    if (!p || p.deletedAt) return refused(`no project ${projectId}`);
    const log = (linkId: number, before: Record<string, unknown>) => tx.insert(audit).values({ crewId: by.id, projectId, action: "keep resource", before, after: { linkId, label }, at: now });
    if (id !== null) {
      const [old] = await tx.select().from(projectLink).where(and(eq(projectLink.id, id), eq(projectLink.projectId, projectId)));
      if (!old) return refused(`${projectId} has no resource ${id}`);
      if (!old.removedAt && old.label === label) return { kind: "done", id, was: "same" };
      await tx.update(projectLink).set({ label, removedAt: null }).where(eq(projectLink.id, id));
      await log(id, { label: old.label, removed: old.removedAt !== null });
      return { kind: "done", id, was: old.removedAt ? null : { label: old.label } };
    }
    const url = input.url === null ? null : webAddress(input.url);
    if (input.url !== null && !url) return refused("Paste a link that starts with https://");
    if ((url === null) === (fileId === null)) return refused("a resource is a link or a file");
    if (fileId !== null) {
      const [file] = await tx.select({ id: attachment.id }).from(attachment).where(and(eq(attachment.id, fileId), eq(attachment.projectId, projectId), isNotNull(attachment.crewId)));
      if (!file) return refused("that file isn't there any more");
    }
    const [same] = await tx.select({ id: projectLink.id }).from(projectLink).where(and(eq(projectLink.projectId, projectId), isNull(projectLink.removedAt), url !== null ? eq(projectLink.url, url) : eq(projectLink.attachmentId, fileId ?? "")));
    if (same) return { kind: "done", id: same.id, was: "same" };
    const [held] = await tx.select({ n: count() }).from(projectLink).where(and(eq(projectLink.projectId, projectId), isNull(projectLink.removedAt)));
    if ((held?.n ?? 0) >= MAX_LINKS) return refused(`${projectId} has ${MAX_LINKS} resources`);
    const [row] = await tx.insert(projectLink).values({ projectId, label, url, attachmentId: fileId, createdBy: by.id, at: now }).returning({ id: projectLink.id });
    if (!row) throw new Error("the resource insert returned nothing");
    await log(row.id, {});
    return { kind: "done", id: row.id, was: null };
  });
});

/** Take one off. Keeping it again by its id puts it back. */
export const dropLink = Effect.fn("dropLink")(function* (input: Mine & { id: number }) {
  const { projectId, id, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ label: string; url?: string }>> => {
    const p = await lockProject(tx, projectId);
    const [old] = p ? await tx.select().from(projectLink).where(and(eq(projectLink.id, id), eq(projectLink.projectId, projectId))) : [];
    if (!old || old.removedAt) return refused(`${projectId} has no resource ${id}`);
    await tx.update(projectLink).set({ removedAt: now }).where(eq(projectLink.id, id));
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "take off resource", before: { label: old.label }, after: { linkId: id }, at: now });
    return { kind: "done", label: old.label, ...(old.url !== null && { url: old.url }) };
  });
});
