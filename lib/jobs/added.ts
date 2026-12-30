// `added:<project>:<email>:<at>`: the client's contact added someone to a project from /c (lib/projects/people.ts enqueues it).
// It emails them the project and a way in, at once. Someone taken off again before it goes gets nothing.
import { and, eq, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { client, crew, project, projectPerson } from "@/lib/db/schema";
import { mailIconUrl } from "@/lib/icons/store";
import { shortDate } from "@/lib/platform/format";
import { addedTo } from "@/lib/projects/people";
import { initials } from "@/lib/requests/save";
import { readProjectWork } from "@/lib/work/load";
import { currentPhase } from "@/lib/work/plan";
import AddedEmail, { addedSubject } from "./emails/added";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { blankSign, cardUrl, roleOf } from "./sign";

export const runAdded = Effect.fn("added")(function* (job: Job) {
  const { use } = yield* Db;
  const { projectId, email } = job.payload;
  if (typeof projectId !== "string" || typeof email !== "string") return yield* new JobFailed({ message: "no project or email in the payload", retryable: false });
  const base = authOrigins().baseURL;
  const found = yield* use(async (db) => {
    const [row] = await db
      .select({ p: project, clientName: client.name, contactName: client.contactName, contactEmail: client.contactEmail })
      .from(project)
      .innerJoin(client, eq(client.id, project.clientId))
      .where(eq(project.id, projectId));
    const [person] = await db.select().from(projectPerson).where(and(eq(projectPerson.projectId, projectId), eq(projectPerson.email, email), isNull(projectPerson.removedAt)));
    if (!row?.p.sharedAt || !person) return null;
    const [owner] = row.p.ownerId ? await db.select({ name: crew.name, title: crew.title, card: crew.card, email: crew.email }).from(crew).where(and(eq(crew.id, row.p.ownerId), isNull(crew.removedAt))) : [];
    const [work, others, replyTo] = await Promise.all([readProjectWork(db, projectId), addedTo(db, projectId), answersTo(db, owner?.email ?? null)]);
    return { ...row, person, owner, work, others, replyTo };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!found) return; // taken off again, or no longer shared
  const { p, clientName, contactName, person, owner, work, others, replyTo } = found;
  if (!replyTo) return yield* new JobFailed({ message: "nobody in the crew has an address for the answer to go to", retryable: false });

  const now = work && currentPhase(work);
  const live = work?.phases.at(-1)?.endIso;
  const title = work?.title || p.name;
  const fields: [string, string][] = [...(now ? [["Where it is", now.name] as [string, string]] : []), ...(live ? [["Live by", shortDate(live)] as [string, string]] : []), ["Added by", contactName.split(/\s+/)[0] ?? contactName]];
  const people = [
    { card: null, initials: initials(contactName), name: contactName, meta: `${clientName}, added you` },
    ...others.map((o) => ({ card: null, initials: initials(o.name), name: o.name, meta: o.email === person.email ? "You, from today" : `Added on ${shortDate(o.addedAt.toISOString().slice(0, 10))}` })),
    ...(owner ? [{ card: cardUrl(base, owner.card), initials: initials(owner.name), name: owner.name, meta: `Runs the project, ${roleOf(owner.title)}` }] : []),
  ];
  const sign = blankSign(base, owner ? `Reply and it goes to ${owner.name.split(/\s+/)[0]}.` : "Reply and it reaches us.");
  yield* sendLetter({
    from: "Blank",
    replyTo,
    to: person.email,
    subject: addedSubject(contactName, title),
    body: AddedEmail({ base, name: person.name, email: person.email, by: contactName, project: title, clientName, fields: fields.slice(0, 3), people, icon: p.icon && mailIconUrl(base, p.icon), sign, url: `${base}/c/${projectId}` }),
    key: job.key,
  });
});
