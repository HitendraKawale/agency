// Who is on a project, for its People page in /c (Doop frame "P1 People"): the client's contact, the people they added
// (lib/projects/people.ts), and the crew who work on it: its owner and whoever has written to them, with what their cards say.
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { client, crew, message, person, project } from "@/lib/db/schema";
import { photoPath } from "@/lib/people/photo";
import { addedTo } from "@/lib/projects/people";
import { run } from "./runtime";

export type ProjectPeople = {
  /** `photo` is their profile picture once they have given one (lib/people/photo.ts) */
  contact: { name: string; email: string | null; photo: string | null };
  added: { name: string; email: string; addedIso: string; photo: string | null }[];
  crew: { id: string; name: string; title: string | null; city: string | null; pass: string | null; owner: boolean }[];
};

export const projectPeople = (projectId: string) =>
  run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db): Promise<ProjectPeople | null> => {
        const [row] = await db.select({ ownerId: project.ownerId, name: client.contactName, email: client.contactEmail }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, projectId));
        if (!row) return null;
        const wrote = await db.selectDistinct({ id: message.crewId }).from(message).where(and(eq(message.projectId, projectId), isNotNull(message.crewId)));
        const ids = [...new Set([row.ownerId, ...wrote.map((w) => w.id)].filter((id): id is string => Boolean(id)))];
        const [people, added] = await Promise.all([
          ids.length ? db.select({ id: crew.id, name: crew.name, title: crew.title, city: crew.city, pass: crew.pass }).from(crew).where(and(inArray(crew.id, ids), isNull(crew.removedAt))) : [],
          addedTo(db, projectId),
        ]);
        const emails = [row.email, ...added.map((a) => a.email)].filter((e): e is string => Boolean(e)).map((e) => e.toLowerCase());
        const faces = emails.length ? await db.select({ email: person.email, photo: person.photo }).from(person).where(inArray(person.email, emails)) : [];
        const photoOf = (email: string | null) => photoPath(faces.find((f) => f.email === email?.toLowerCase())?.photo);
        return {
          contact: { name: row.name, email: row.email, photo: photoOf(row.email) },
          added: added.map((a) => ({ name: a.name, email: a.email, addedIso: a.addedAt.toISOString().slice(0, 10), photo: photoOf(a.email) })),
          crew: people.map((c) => ({ ...c, owner: c.id === row.ownerId })).sort((a, b) => Number(b.owner) - Number(a.owner)),
        };
      });
    }),
  );
