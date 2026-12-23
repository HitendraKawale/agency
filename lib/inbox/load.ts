// The Inbox out of Postgres, in the shape the fixtures have (lib/platform/inbox.ts). An item is a /contact
// request that still needs a reply from us: its project is open (not paused or closed) and hasn't been marked
// as waiting on the client. Its owner is the project's owner. A reply answers it, unless the reply's email
// failed, which brings it back. Spam is listed apart, and can be put back.
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { client, crew, message, note, outbox, project, request } from "@/lib/db/schema";
import type { InboxData, InboxItem, Thread, ThreadEntry } from "@/lib/platform/inbox";
import { initials, summaryOf } from "@/lib/requests/save";

/** How many spam requests are listed, newest first. */
const SPAM_ROWS = 100;
/** An answered item stays loaded this long, so it doesn't vanish from under the person who answered it. */
const ANSWERED_MS = 24 * 3_600_000;

/** The outbox key of a reply's email, and the same in a query. */
export const replyKey = (messageId: number) => `reply:${messageId}`;
const sqlReplyKey = sql<string>`'reply:' || ${message.id}`;

export const loadInbox = Effect.fn("loadInbox")(function* (now: Date) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<InboxData> => {
    const rows = () =>
      db
        .select({ r: request, p: project, contactEmail: client.contactEmail })
        .from(request)
        .innerJoin(project, eq(project.id, request.projectId))
        .innerJoin(client, eq(client.id, project.clientId));
    const recent = new Date(now.getTime() - ANSWERED_MS);
    // a replied-to project is waiting on the client; it still loads for a day, and while its email is dead
    const replied = db.select({ id: message.projectId }).from(message).where(gte(message.at, recent));
    const failed = db
      .select({ id: message.projectId })
      .from(outbox)
      .innerJoin(message, eq(outbox.key, sqlReplyKey))
      .where(and(eq(outbox.kind, "reply"), isNotNull(outbox.deadAt)));
    const [people, open, junk] = await Promise.all([
      db.select({ id: crew.id, name: crew.name, initials: crew.initials }).from(crew).orderBy(asc(crew.name)),
      rows()
        .where(
          and(
            isNull(request.spamAt),
            isNull(project.closedAt),
            isNull(project.pausedAt),
            or(eq(project.ball, "us"), inArray(project.id, replied), inArray(project.id, failed)),
          ),
        )
        .orderBy(desc(request.id)),
      rows().where(isNotNull(request.spamAt)).orderBy(desc(request.id)).limit(SPAM_ROWS),
    ]);
    const all = [...open, ...junk];
    const ids = all.map((x) => x.p.id);

    const [replies, notes] = ids.length
      ? await Promise.all([
          db
            .select({ m: message, name: crew.name, initials: crew.initials, doneAt: outbox.doneAt, deadAt: outbox.deadAt })
            .from(message)
            .innerJoin(crew, eq(crew.id, message.crewId))
            .leftJoin(outbox, eq(outbox.key, sqlReplyKey))
            .where(inArray(message.projectId, ids))
            .orderBy(asc(message.id)),
          db
            .select({ n: note, name: crew.name, initials: crew.initials })
            .from(note)
            .innerJoin(crew, eq(crew.id, note.crewId))
            .where(inArray(note.projectId, ids))
            .orderBy(asc(note.id)),
        ])
      : [[], []];

    const items: InboxItem[] = [];
    const threads: Thread[] = [];
    for (const { r, p, contactEmail } of all) {
      const mine = replies.filter((x) => x.m.projectId === p.id);
      const last = mine.at(-1);
      const unsent = Boolean(last?.deadAt);
      const answered = last !== undefined && !unsent;
      const sender = { name: r.name, initials: initials(r.name) };
      const first = `request-${r.id}`;
      const entries: ThreadEntry[] = [
        { kind: "message", id: first, author: sender, crew: false, atIso: r.at.toISOString(), body: r.details, state: "sent" },
        ...mine.map(
          (x): ThreadEntry => ({
            kind: "message",
            id: `message-${x.m.id}`,
            author: { name: x.name, initials: x.initials },
            crew: true,
            atIso: x.m.at.toISOString(),
            body: x.m.body,
            state: x.deadAt ? "failed" : x.doneAt ? "sent" : "sending",
            messageId: x.m.id,
          }),
        ),
        ...notes
          .filter((x) => x.n.projectId === p.id)
          .map((x): ThreadEntry => ({ kind: "note", id: `note-${x.n.id}`, author: { name: x.name, initials: x.initials }, atIso: x.n.at.toISOString(), body: x.n.body, state: "sent" })),
      ];
      entries.sort((a, b) => a.atIso.localeCompare(b.atIso));
      items.push({
        id: first,
        kind: "request",
        ownerId: p.ownerId,
        sender,
        title: r.company || r.name,
        line: summaryOf(r.details),
        receivedIso: r.at.toISOString(),
        replyByIso: null,
        threadId: p.id,
        messageId: first,
        spam: r.spamAt !== null,
        answered,
        unsent,
        stored: { requestId: r.id, projectId: p.id, rev: p.rev, email: contactEmail ?? r.email, lastMessageId: last?.m.id ?? null },
      });
      threads.push({ id: p.id, title: r.company || r.name, label: r.spamAt ? "Spam" : "New request", basis: [], pipelineId: r.spamAt ? undefined : p.id, entries });
    }
    return { items, threads, crew: people, nowIso: now.toISOString(), live: true };
  });
});
