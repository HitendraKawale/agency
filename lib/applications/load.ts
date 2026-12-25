// The applications out of Postgres with their crew notes and our replies, which are read back from the outbox.
import { asc, eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { application, applicationNote, crew, outbox } from "@/lib/db/schema";
import type { ApplicationsData } from "./application";
import { withoutDetails } from "./private";
import { readReply, REPLY } from "./write";

export const loadApplications = Effect.fn("loadApplications")(function* (now: Date) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<ApplicationsData> => {
    const [rows, notes, jobs, people] = await Promise.all([
      db.select().from(application),
      db.select().from(applicationNote).orderBy(asc(applicationNote.id)),
      db.select().from(outbox).where(eq(outbox.kind, REPLY)).orderBy(asc(outbox.id)),
      db.select({ id: crew.id, name: crew.name, initials: crew.initials, removedAt: crew.removedAt }).from(crew).orderBy(crew.name),
    ]);
    const crewOf = (id: string) => {
      const c = people.find((p) => p.id === id);
      return c ? { id: c.id, name: c.name, initials: c.initials } : { id, name: "Crew", initials: "?" };
    };
    const replies = jobs.map((j) => ({ job: j, ...readReply(j.payload) }));
    return {
      applications: rows.map((a) => ({
        id: a.id,
        name: a.name,
        email: a.email,
        role: a.role,
        links: a.links,
        body: a.body,
        step: a.step,
        ownerId: a.ownerId,
        rev: a.rev,
        atIso: a.at.toISOString(),
        notes: notes.filter((n) => n.applicationId === a.id).map((n) => ({ id: n.id, author: crewOf(n.crewId), body: n.body, atIso: n.at.toISOString() })),
        replies: replies
          .filter((r) => r.applicationId === a.id)
          .map((r) => ({ id: r.job.id, author: crewOf(r.crewId), body: r.body, atIso: r.atIso, state: r.job.deadAt ? ("failed" as const) : r.job.doneAt ? ("sent" as const) : ("sending" as const) })),
      })),
      crew: people.filter((p) => !p.removedAt).map((p) => crewOf(p.id)),
      nowIso: now.toISOString(),
      live: true,
    };
  });
}, withoutDetails);

/** How many nobody has answered yet, for the sidebar. */
export const countNew = Effect.fn("countNew")(function* () {
  const { use } = yield* Db;
  return yield* use((db) => db.$count(application, eq(application.step, "new")));
}, withoutDetails);
