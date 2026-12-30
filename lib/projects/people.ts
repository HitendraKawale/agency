// The people on a project (table `project_person`): its client's contact, and anyone the contact added from /c. Each of them,
// while the project is shared, signs in and does everything the contact can (`personOn` is the one check every client write
// makes), and every email about the project goes to the contact with the others copied in (`copiedOn`). Only the contact adds
// or removes people; the crew can remove anyone from the Client page. Adding someone emails them (`added:`, lib/jobs/added.ts).
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import type { Database } from "@/lib/db/db";
import { activity, audit, client, crew, project, projectPerson } from "@/lib/db/schema";
import { enqueue } from "@/lib/jobs/outbox";
import { firstName } from "@/lib/platform/format";
import { initials } from "@/lib/requests/save";
import type { Editor } from "./edit";
import { lockProject, refused, transact, type Outcome } from "./transact";

type Reader = Pick<Database, "select">;

/** How many people a contact can add to one project. */
export const MAX_PEOPLE = 10;
const lower = (email: string) => email.trim().toLowerCase();
const looksLikeEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export type OnProject = { name: string; email: string; contact: boolean };

/** Who `email` is on project `projectId`: its client's contact or someone the contact added; null when neither. */
export async function personOn(db: Reader, projectId: string, email: string): Promise<OnProject | null> {
  const address = lower(email);
  const [c] = await db.select({ name: client.contactName, email: client.contactEmail }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, projectId));
  if (c?.email && lower(c.email) === address) return { name: c.name, email: address, contact: true };
  const [p] = await db
    .select({ name: projectPerson.name })
    .from(projectPerson)
    .where(and(eq(projectPerson.projectId, projectId), eq(projectPerson.email, address), isNull(projectPerson.removedAt)));
  return p ? { name: p.name, email: address, contact: false } : null;
}

export type Person = { name: string; email: string; addedBy: string; addedAt: Date };

/** The people the contact added to a project, oldest first. */
export async function addedTo(db: Reader, projectId: string): Promise<Person[]> {
  return db
    .select({ name: projectPerson.name, email: projectPerson.email, addedBy: projectPerson.addedBy, addedAt: projectPerson.addedAt })
    .from(projectPerson)
    .where(and(eq(projectPerson.projectId, projectId), isNull(projectPerson.removedAt)))
    .orderBy(asc(projectPerson.addedAt));
}

/** Who an email about project `projectId` copies in: everyone added, less the addresses it already goes to. */
export async function copiedOn(db: Reader, projectId: string, already: readonly (string | null | undefined)[]): Promise<string[]> {
  const skip = new Set(already.filter((a): a is string => Boolean(a)).map(lower));
  return (await addedTo(db, projectId)).map((p) => p.email).filter((e) => !skip.has(e));
}

/** The shared projects `email` was added to, newest share first, with the name they were added under. */
export async function addedToShared(db: Reader, email: string): Promise<{ projectId: string; name: string; sharedAt: Date }[]> {
  const rows = await db
    .select({ projectId: project.id, name: projectPerson.name, sharedAt: project.sharedAt })
    .from(projectPerson)
    .innerJoin(project, eq(project.id, projectPerson.projectId))
    .where(and(eq(projectPerson.email, lower(email)), isNull(projectPerson.removedAt), sql`${project.sharedAt} is not null`));
  return rows.flatMap((r) => (r.sharedAt ? [{ ...r, sharedAt: r.sharedAt }] : []));
}

/** The contact adds someone to a project of theirs, and they are emailed a way in at once. */
export const addPerson = Effect.fn("addPerson")(function* (input: { projectId: string; by: string; name: string; email: string; now?: Date }) {
  const now = input.now ?? new Date();
  const name = input.name.trim().replace(/\s+/g, " ");
  const email = lower(input.email);
  return yield* transact(async (tx): Promise<Outcome<{ person: Person }>> => {
    const p = await lockProject(tx, input.projectId);
    if (!p?.sharedAt) return refused("This project isn't shared with you.");
    const me = await personOn(tx, p.id, input.by);
    if (!me?.contact) return refused("Only the project's main contact can add people.");
    if (!name || name.length > 60) return refused("Give their name, up to 60 letters.");
    if (!looksLikeEmail(email)) return refused("That doesn't look like an email address.");
    if (await personOn(tx, p.id, email)) return refused(`${email} is already on this project.`);
    const [ours] = await tx.select({ id: crew.id }).from(crew).where(eq(crew.email, email));
    if (ours) return refused("That address is someone at Blank. They're on the project already.");
    if ((await addedTo(tx, p.id)).length >= MAX_PEOPLE) return refused(`A project can have ${MAX_PEOPLE} people besides you. Take someone off first.`);
    const [row] = await tx.insert(projectPerson).values({ projectId: p.id, email, name, addedBy: me.email, addedAt: now }).returning();
    await tx.insert(activity).values({ projectId: p.id, initials: initials(me.name), text: `${firstName(me.name)} added ${name} to the project`, at: now });
    await enqueue(tx, { kind: "added", key: `added:${p.id}:${email}:${now.getTime()}`, payload: { projectId: p.id, email }, runAfter: now });
    return { kind: "done", person: { name, email, addedBy: me.email, addedAt: row?.addedAt ?? now } };
  });
});

export type RemovedBy = { kind: "client"; email: string } | { kind: "crew"; editor: Editor };

/** Take someone off a project: the contact from /c, or the crew. They can't sign in to it from their next request. */
export const removePerson = Effect.fn("removePerson")(function* (input: { projectId: string; email: string; by: RemovedBy; now?: Date }) {
  const now = input.now ?? new Date();
  const email = lower(input.email);
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, input.projectId);
    if (!p) return refused(`There is no project ${input.projectId}.`);
    const me = input.by.kind === "client" ? await personOn(tx, p.id, input.by.email) : null;
    if (input.by.kind === "client" && !me?.contact) return refused("Only the project's main contact can take people off.");
    const [row] = await tx
      .select()
      .from(projectPerson)
      .where(and(eq(projectPerson.projectId, p.id), eq(projectPerson.email, email), isNull(projectPerson.removedAt)));
    if (!row) return refused(`${email} isn't on this project.`);
    await tx.update(projectPerson).set({ removedAt: now }).where(eq(projectPerson.id, row.id));
    const who = input.by.kind === "crew" ? input.by.editor.name : (me?.name ?? "");
    await tx.insert(activity).values({ projectId: p.id, initials: initials(who), text: `${firstName(who)} took ${row.name} off the project`, at: now });
    if (input.by.kind === "crew") await tx.insert(audit).values({ crewId: input.by.editor.id, projectId: p.id, action: "person removed", before: { email, name: row.name }, after: {}, at: now });
    return { kind: "done" };
  });
});
