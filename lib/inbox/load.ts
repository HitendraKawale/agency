// The Inbox out of Postgres, in the shape the fixtures have (lib/platform/inbox.ts): one item for each project whose
// client is waiting for us. They sent a /contact request, or wrote about their proposal in /c. The project is open
// (not paused or closed) and hasn't been marked as waiting on the client; its owner is the item's owner. A reply
// answers it, and so does sending a proposal, unless the email failed, which brings it back. Spam is listed apart,
// and can be put back.
import { and, asc, desc, eq, exists, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { acceptance, client, crew, message, note, outbox, project, proposal, proposalVersion, request } from "@/lib/db/schema";
import type { InboxData, InboxItem, Thread, ThreadEntry } from "@/lib/platform/inbox";
import { firstName, formatRupees } from "@/lib/platform/format";
import { initials, summaryOf } from "@/lib/requests/save";

/** How many spam requests are listed, newest first. */
const SPAM_ROWS = 100;
/** An answered item stays loaded this long, so it doesn't vanish from under the person who answered it. */
const ANSWERED_MS = 24 * 3_600_000;

/** The outbox key of a reply's email, and the same in a query. */
export const replyKey = (messageId: number) => `reply:${messageId}`;
const sqlReplyKey = sql<string>`'reply:' || ${message.id}`;
const sqlVersionKey = sql<string>`'proposal:' || ${proposalVersion.id}`;

export const loadInbox = Effect.fn("loadInbox")(function* (now: Date) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<InboxData> => {
    const rows = () =>
      db
        .select({ r: request, p: project, contactName: client.contactName, contactEmail: client.contactEmail })
        .from(project)
        .innerJoin(client, eq(client.id, project.clientId))
        .leftJoin(request, eq(request.projectId, project.id));
    const recent = new Date(now.getTime() - ANSWERED_MS);
    const wrote = db.select({ id: message.id }).from(message).where(and(eq(message.projectId, project.id), isNotNull(message.clientName)));
    // an answered project is waiting on the client; it still loads for a day, and while its email is dead
    const answeredLately = [
      db.select({ id: message.projectId }).from(message).where(gte(message.at, recent)),
      db.select({ id: proposalVersion.projectId }).from(proposalVersion).where(gte(proposalVersion.sentAt, recent)),
      db.select({ id: message.projectId }).from(outbox).innerJoin(message, eq(outbox.key, sqlReplyKey)).where(isNotNull(outbox.deadAt)),
      db.select({ id: proposalVersion.projectId }).from(outbox).innerJoin(proposalVersion, eq(outbox.key, sqlVersionKey)).where(isNotNull(outbox.deadAt)),
    ].map((ids) => inArray(project.id, ids));
    const [people, open, junk] = await Promise.all([
      db.select({ id: crew.id, name: crew.name, initials: crew.initials }).from(crew).where(isNull(crew.removedAt)).orderBy(asc(crew.name)),
      rows()
        .where(
          and(isNull(request.spamAt), isNull(project.closedAt), isNull(project.pausedAt), or(and(eq(project.ball, "us"), or(isNotNull(request.id), exists(wrote))), ...answeredLately)),
        )
        .orderBy(desc(project.createdAt), desc(request.id)),
      rows().where(isNotNull(request.spamAt)).orderBy(desc(request.id)).limit(SPAM_ROWS),
    ]);
    const all = [...open, ...junk];
    const ids = all.map((x) => x.p.id);

    const [messages, notes, versions, signed] = ids.length
      ? await Promise.all([
          db
            .select({ m: message, name: crew.name, initials: crew.initials, doneAt: outbox.doneAt, deadAt: outbox.deadAt })
            .from(message)
            .leftJoin(crew, eq(crew.id, message.crewId))
            .leftJoin(outbox, eq(outbox.key, sqlReplyKey))
            .where(inArray(message.projectId, ids))
            .orderBy(asc(message.id)),
          db
            .select({ n: note, name: crew.name, initials: crew.initials })
            .from(note)
            .innerJoin(crew, eq(crew.id, note.crewId))
            .where(inArray(note.projectId, ids))
            .orderBy(asc(note.id)),
          db
            .select({ id: proposalVersion.id, projectId: proposalVersion.projectId, number: proposal.number, version: proposalVersion.version, totalPaise: proposalVersion.totalPaise, at: proposalVersion.sentAt, name: crew.name, deadAt: outbox.deadAt })
            .from(proposalVersion)
            .innerJoin(proposal, eq(proposal.projectId, proposalVersion.projectId))
            .innerJoin(crew, eq(crew.id, proposalVersion.sentBy))
            .leftJoin(outbox, eq(outbox.key, sqlVersionKey))
            .where(inArray(proposalVersion.projectId, ids))
            .orderBy(asc(proposalVersion.version)),
          db.select({ projectId: acceptance.projectId, name: acceptance.signerName, at: acceptance.at }).from(acceptance).where(inArray(acceptance.projectId, ids)),
        ])
      : [[], [], [], []];

    const items: InboxItem[] = [];
    const threads: Thread[] = [];
    for (const { r, p, contactName, contactEmail } of all) {
      const mine = messages.filter((x) => x.m.projectId === p.id);
      const sent = versions.filter((v) => v.projectId === p.id);
      const [version, reply, asked] = [sent.at(-1), mine.findLast((x) => x.m.crewId), mine.findLast((x) => !x.m.crewId)];
      // what they are waiting on: the last thing they wrote, or the request that started it
      const waiting = asked
        ? { id: `message-${asked.m.id}`, name: asked.m.clientName ?? contactName, body: asked.m.body, at: asked.m.at }
        : r && { id: `request-${r.id}`, name: r.name, body: r.details, at: r.at };
      // and our last answer to it, by whichever went later
      const ours = [reply && { at: reply.m.at, deadAt: reply.deadAt }, version && { at: version.at, deadAt: version.deadAt }]
        .filter((x) => x !== undefined)
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .at(-1);
      const unsent = Boolean(ours?.deadAt);
      // a project added by hand has nothing to answer until its client writes, or an email to them fails
      if (!waiting && !unsent) continue;
      const answered = ours !== undefined && !unsent && (!waiting || ours.at >= waiting.at);
      const name = waiting?.name ?? contactName;
      const title = r?.company || r?.name || p.name;

      const entries: ThreadEntry[] = [];
      if (r) entries.push({ kind: "message", id: `request-${r.id}`, author: { name: r.name, initials: initials(r.name) }, crew: false, atIso: r.at.toISOString(), body: r.details, state: "sent" });
      for (const { m, name, initials: letters, doneAt, deadAt } of mine) {
        const from = { id: `message-${m.id}`, kind: "message" as const, atIso: m.at.toISOString(), body: m.body };
        if (m.crewId) entries.push({ ...from, author: { name: name ?? "", initials: letters ?? "" }, crew: true, state: deadAt ? "failed" : doneAt ? "sent" : "sending", messageId: m.id });
        else entries.push({ ...from, author: { name: m.clientName ?? "", initials: initials(m.clientName ?? "") }, crew: false, state: "sent", anchor: m.kind === "changes" ? `Asks for changes${m.anchor ? `, ${m.anchor}` : ""}` : (m.anchor ?? undefined) });
      }
      for (const v of sent) {
        const text = `${v.name} sent ${v.number}, version ${v.version}, at ${formatRupees(v.totalPaise)}${v.deadAt ? ". Its email didn't go" : ""}`;
        entries.push({ kind: "event", id: `version-${v.id}`, glyph: v.deadAt ? "failed" : "proposal", text, atIso: v.at.toISOString() });
      }
      const acceptedBy = signed.find((a) => a.projectId === p.id);
      if (acceptedBy) entries.push({ kind: "event", id: `accepted-${p.id}`, glyph: "accepted", text: `${firstName(acceptedBy.name)} accepted ${version?.number ?? "it"}`, atIso: acceptedBy.at.toISOString() });
      for (const { n, name, initials: letters } of notes.filter((x) => x.n.projectId === p.id)) {
        entries.push({ kind: "note", id: `note-${n.id}`, author: { name, initials: letters }, atIso: n.at.toISOString(), body: n.body, state: "sent" });
      }
      entries.sort((a, b) => a.atIso.localeCompare(b.atIso));

      const spam = Boolean(r?.spamAt);
      items.push({
        id: p.id,
        kind: asked ? "message" : "request",
        ownerId: people.some((x) => x.id === p.ownerId) ? p.ownerId : null,
        sender: { name, initials: initials(name) },
        title,
        line: summaryOf(waiting?.body ?? p.summary),
        receivedIso: (waiting?.at ?? ours?.at ?? p.createdAt).toISOString(),
        replyByIso: null,
        asks: Boolean(asked),
        threadId: p.id,
        messageId: waiting?.id,
        spam,
        answered,
        unsent,
        stored: { projectId: p.id, requestId: r?.id ?? null, rev: p.rev, email: contactEmail ?? r?.email ?? "", lastMessageId: reply?.m.id ?? null },
      });
      threads.push({ id: p.id, title, label: spam ? "Spam" : version ? `Proposal ${version.number}` : asked ? "Message" : "New request", basis: [], pipelineId: spam ? undefined : p.id, entries });
    }
    return { items, threads, crew: people, nowIso: now.toISOString(), live: true };
  });
});
