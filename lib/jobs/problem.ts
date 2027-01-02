// The two emails about something a client says is broken. `broken:<message id>` tells whoever leads the project at once, or
// every admin when nobody does, because a client whose site is down can't wait for one of us to open the Inbox.
// `fixed:<message id>` tells the client it is mended, 10 seconds after we said so, with what we changed, and asks if it works.
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { attachment, client, crew, message, project } from "@/lib/db/schema";
import { mailIconUrl } from "@/lib/icons/store";
import { sentLine } from "@/lib/platform/desk";
import { pieceOf } from "@/lib/projects/files";
import { hearBy } from "@/lib/requests/promise";
import { BrokenEmail, brokenSubject, FixedEmail, fixedSubject } from "./emails/problem";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { blankSign, REPLY_TO_ME, signOf } from "./sign";
import { asked, bad, text } from "./work";

const readProblem = (id: number) =>
  asked(async (db) => {
    const [row] = await db
      .select({ m: message, p: project, clientName: client.name, to: client.contactEmail })
      .from(message)
      .innerJoin(project, eq(project.id, message.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .where(and(eq(message.id, id), eq(message.broken, true), isNull(project.deletedAt)));
    if (!row) return null;
    const files = await db.select({ id: attachment.id, name: attachment.name, kind: attachment.kind, seconds: attachment.seconds, peaks: attachment.peaks }).from(attachment).where(eq(attachment.messageId, id)).orderBy(asc(attachment.at), asc(attachment.id));
    const base = authOrigins().baseURL;
    return { ...row, base, body: row.m.body, sent: files.length ? sentLine(files.map(pieceOf)) : null, icon: row.p.icon && mailIconUrl(base, row.p.icon) };
  });

export const runBroken = Effect.fn("broken")(function* (job: Job) {
  const id = Number(job.payload.messageId);
  if (!Number.isInteger(id)) return yield* bad("messageId");
  const found = yield* readProblem(id);
  // mended before this went, or the project is gone
  if (!found || found.m.fixedAt) return;
  const { m, p, clientName, base, body, sent, icon } = found;
  const people = yield* asked((db) => db.select({ id: crew.id, name: crew.name, email: crew.email, role: crew.role }).from(crew).where(and(isNull(crew.removedAt), isNotNull(crew.email))).orderBy(asc(crew.id)));
  const lead = people.find((c) => c.id === p.ownerId);
  const [first, ...rest] = (lead ? [lead] : people.filter((c) => c.role === "admin")).flatMap((c) => (c.email ? [c.email] : []));
  if (!first) return yield* new JobFailed({ message: "nobody in the crew has an address to tell", retryable: false });
  const who = m.clientName ?? clientName;
  const url = `${base}/admin/inbox?view=everyone&item=${encodeURIComponent(p.id)}`;
  yield* sendLetter({
    from: "Blank",
    // an answer to this email goes to them, but the Inbox is where it is kept
    replyTo: text(job.payload.email) ?? found.to ?? first,
    to: first,
    cc: rest,
    subject: brokenSubject(p.name, m.blocking),
    body: BrokenEmail({ base, who, project: p.name, body, sent, blocking: m.blocking, byIso: hearBy(m.at, m.blocking), at: m.at, icon, url, led: Boolean(lead), sign: blankSign(base, `Answer it in the Inbox, so ${who.split(/\s+/)[0]} has it in one place.`) }),
    key: job.key,
  });
});

export const runFixed = Effect.fn("fixed")(function* (job: Job) {
  const id = Number(job.payload.messageId);
  if (!Number.isInteger(id)) return yield* bad("messageId");
  const found = yield* readProblem(id);
  if (!found?.m.fixedAt || !found.p.sharedAt) return;
  const { m, p, to, base, body, sent, icon } = found;
  const { sign, by, replyTo } = yield* asked(async (db) => {
    const [by] = m.fixedBy ? await db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, m.fixedBy)) : [];
    return { by, sign: await signOf(db, base, m.fixedBy, REPLY_TO_ME), replyTo: await answersTo(db, by?.email ?? null) };
  });
  if (!to) return yield* new JobFailed({ message: `${p.id} has no contact email`, retryable: false });
  if (!replyTo) return yield* new JobFailed({ message: "nobody in the crew has an address for the answer to go to", retryable: false });
  yield* sendLetter({ from: by?.name ?? "Blank", replyTo, to, projectId: p.id, subject: fixedSubject(body), body: FixedEmail({ base, project: p.name, body, sent, note: m.fixNote, reportedAt: m.at, fixedAt: m.fixedAt ?? m.at, icon, url: `${base}/c/${p.id}`, sign }), key: job.key });
});
