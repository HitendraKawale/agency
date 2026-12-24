// Editing a client's contact from a project of theirs. The email is what the client signs in to /c with, so
// changing it moves that sign-in: the old address is out on its next request (lib/auth/auth.ts looks the
// address up each time). It can't be cleared while a project of theirs is shared, or nobody could open it.
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Db } from "@/lib/db/db";
import { activity, audit, client, crew, project } from "@/lib/db/schema";
import { cut, EMAIL } from "@/lib/requests/body";
import { EditRefused, StaleEdit, type Editor } from "./edit";

/** Role and email can be empty. */
export const Contact = Schema.Struct({ name: cut(80), role: cut(80), email: cut(120) }).check(
  Schema.makeFilter((c) => (c.name && (!c.email || EMAIL.test(c.email)) ? undefined : "a name, and a real email or none")),
);
export type Contact = typeof Contact.Type;

const same = (a: Contact, b: Contact) => a.name === b.name && a.role === b.role && a.email === b.email;

/**
 * Set the contact of project `projectId`'s client to `to`. `from` is what the person was looking at; if the
 * contact has changed since, nothing is written and the edit fails as StaleEdit.
 */
export const editContact = Effect.fn("editContact")(function* (input: { projectId: string; from: Contact; to: Contact; by: Editor; now?: Date }) {
  const { projectId, from, to, by } = input;
  const now = input.now ?? new Date();
  const { use } = yield* Db;
  const outcome = yield* use((db) =>
    db.transaction(async (tx): Promise<null | EditRefused | StaleEdit> => {
      const [p] = await tx.select({ clientId: project.clientId }).from(project).where(eq(project.id, projectId));
      const [c] = p ? await tx.select().from(client).where(eq(client.id, p.clientId)).for("update") : [];
      if (!c) return new EditRefused({ reason: `no project ${projectId}` });
      const before: Contact = { name: c.contactName, role: c.contactRole ?? "", email: c.contactEmail ?? "" };
      if (!same(before, from)) {
        const [last] = await tx
          .select({ name: crew.name, at: audit.at })
          .from(audit)
          .innerJoin(crew, eq(crew.id, audit.crewId))
          .innerJoin(project, eq(project.id, audit.projectId))
          .where(and(eq(project.clientId, c.id), eq(audit.action, "contact")))
          .orderBy(desc(audit.id))
          .limit(1);
        return new StaleEdit({ by: last?.name ?? null, secondsAgo: last ? Math.max(0, Math.round((now.getTime() - last.at.getTime()) / 1000)) : null });
      }
      if (same(before, to)) return null;
      if (!to.email) {
        const [shared] = await tx
          .select({ id: project.id })
          .from(project)
          .where(and(eq(project.clientId, c.id), isNotNull(project.sharedAt)))
          .limit(1);
        if (shared) return new EditRefused({ reason: `${shared.id} is shared, so its contact needs an email` });
      }
      await tx
        .update(client)
        .set({ contactName: to.name, contactRole: to.role || null, contactEmail: to.email || null })
        .where(eq(client.id, c.id));
      await tx.insert(activity).values({ projectId, initials: by.initials, text: `${by.name} changed the contact${before.name === to.name ? "" : ` to ${to.name}`}`, at: now });
      await tx.insert(audit).values({ crewId: by.id, projectId, action: "contact", before, after: to, at: now });
      return null;
    }),
  );
  if (outcome) return yield* outcome;
});
