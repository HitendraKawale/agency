// The Inbox out of Postgres, in the shape the fixtures have (lib/platform/inbox.ts): one item for each project whose
// client is waiting for us. They sent a /contact request, or wrote about their proposal in /c. The project is open
// (not paused or closed) and hasn't been marked as waiting on the client; its owner is the item's owner. A reply
// answers it, and so does sending a proposal, unless the email failed, which brings it back. Spam is listed apart,
// and can be put back.
import { and, asc, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, max, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { changeLine, endMove, isAccepted } from "@/lib/changes/change";
import { readChanges, readProjectChanges, readSignedLines } from "@/lib/changes/load";
import { Db, type Database } from "@/lib/db/db";
import { acceptance, attachment, audit, change, client, crew, handover, invoice, message, needReceived, note, outbox, paymentClaim, phaseProgress, project, proposal, proposalVersion, request } from "@/lib/db/schema";
import { sentLine } from "@/lib/platform/desk";
import type { InboxData, InboxItem, Thread, ThreadEntry } from "@/lib/platform/inbox";
import { firstName, formatRupees } from "@/lib/platform/format";
import { answersElsewhere, unansweredIn, type Elsewhere } from "@/lib/projects/answered";
import { pieceOf } from "@/lib/projects/files";
import { initials, summaryOf, type Tx } from "@/lib/requests/save";
import { eveningEnds, hearBy } from "@/lib/requests/promise";
import { readProjectWork, readWork } from "@/lib/work/load";
import type { Work } from "@/lib/work/plan";

/** How many spam requests are listed, newest first. */
const SPAM_ROWS = 100;
/** An answered item stays loaded this long, so it doesn't vanish from under the person who answered it. */
const ANSWERED_MS = 24 * 3_600_000;
/** What a client did that needs no answer, an approval or something they sent, is listed until the crew does something on the project, or this long. */
const NEWS_MS = 7 * 24 * 3_600_000;

/** The outbox key of a reply's email, and the same in a query. */
export const replyKey = (messageId: number) => `reply:${messageId}`;
const sqlReplyKey = sql<string>`'reply:' || ${message.id}`;
const sqlVersionKey = sql<string>`'proposal:' || ${proposalVersion.id}`;

/** One of us said by hand that the move is the client's: `handed` (lib/projects/answered.ts), in a query. */
const sqlHanded = sql`${audit.action} = 'ball' and ${audit.after}->>'ball' = 'client'`;

/** What has answered project `id`'s client besides a reply, for a write that has to know whether anything is still open. */
export async function answeredElsewhere(db: Pick<Database, "select"> | Tx, id: string): Promise<Elsewhere> {
  const [versions, byHand, changes, work, progress] = await Promise.all([
    db.select({ at: proposalVersion.sentAt }).from(proposalVersion).where(eq(proposalVersion.projectId, id)),
    db.select({ at: audit.at }).from(audit).where(and(eq(audit.projectId, id), sqlHanded)),
    readProjectChanges(db, id),
    readProjectWork(db, id),
    db.select({ id: phaseProgress.phaseId, at: phaseProgress.approvedAt }).from(phaseProgress).where(eq(phaseProgress.projectId, id)),
  ]);
  return answersElsewhere({ whole: [...versions, ...byHand].map((x) => x.at), changes, work, approvedAt: new Map(progress.flatMap((x) => (x.at ? [[x.id, x.at] as const] : []))) });
}

/**
 * Whether project `p`'s client has asked something nobody has answered, so the move stays ours whatever else we send them.
 * `ready` is the title of work they are being asked to try now, which answers what they said wasn't right with it.
 */
export async function stillAsked(tx: Tx, p: { id: string; ball: string }, ready?: { title: string; at: Date }): Promise<boolean> {
  if (p.ball !== "us") return false;
  const said = await tx.select({ id: message.id, crewId: message.crewId, anchor: message.anchor, at: message.at, answers: message.answers, fixedAt: message.fixedAt }).from(message).where(eq(message.projectId, p.id)).orderBy(asc(message.id));
  const other = await answeredElsewhere(tx, p.id);
  return unansweredIn(said, ready ? { ...other, readyAt: new Map([...other.readyAt, [ready.title, ready.at]]) } : other).length > 0;
}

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
    const lately = new Date(now.getTime() - NEWS_MS);
    const wrote = db.select({ id: message.id }).from(message).where(and(eq(message.projectId, project.id), isNotNull(message.clientName)));
    // once it is closed, only what they have written since is ours to answer (lib/projects/care.ts)
    const wroteSince = db.select({ id: message.id }).from(message).where(and(eq(message.projectId, project.id), isNotNull(message.clientName), gt(message.at, project.closedAt)));
    // an answered project is waiting on the client; it still loads for a day, and while its email is dead
    const answeredLately = [
      db.select({ id: message.projectId }).from(message).where(gte(message.at, recent)),
      db.select({ id: proposalVersion.projectId }).from(proposalVersion).where(gte(proposalVersion.sentAt, recent)),
      db.select({ id: message.projectId }).from(outbox).innerJoin(message, eq(outbox.key, sqlReplyKey)).where(isNotNull(outbox.deadAt)),
      db.select({ id: proposalVersion.projectId }).from(outbox).innerJoin(proposalVersion, eq(outbox.key, sqlVersionKey)).where(isNotNull(outbox.deadAt)),
      db.select({ id: phaseProgress.projectId }).from(phaseProgress).where(and(isNull(phaseProgress.approvedCrew), gte(phaseProgress.approvedAt, lately))),
      db.select({ id: needReceived.projectId }).from(needReceived).where(and(isNull(needReceived.crewId), gte(needReceived.at, lately))),
      db.select({ id: change.projectId }).from(change).where(or(gte(change.pricedAt, recent), gte(change.answeredAt, lately), and(isNotNull(change.doneBy), gte(change.doneAt, lately)))),
      db.select({ id: paymentClaim.projectId }).from(paymentClaim).where(and(isNull(paymentClaim.checkedAt), gte(paymentClaim.at, lately))),
      db.select({ id: handover.projectId }).from(handover).where(or(gte(handover.quoteApprovedAt, lately), and(eq(handover.quote, ""), gte(handover.quoteAskedAt, lately)))),
    ].map((ids) => inArray(project.id, ids));
    const [people, open, junk] = await Promise.all([
      db.select({ id: crew.id, name: crew.name, initials: crew.initials }).from(crew).where(isNull(crew.removedAt)).orderBy(asc(crew.name)),
      rows()
        .where(
          and(isNull(request.spamAt), isNull(project.deletedAt), or(isNull(project.closedAt), exists(wroteSince)), or(isNotNull(project.closedAt), isNull(project.pausedAt)), or(and(eq(project.ball, "us"), or(isNotNull(request.id), exists(wrote))), ...answeredLately)),
        )
        .orderBy(desc(project.createdAt), desc(request.id)),
      rows().where(isNotNull(request.spamAt)).orderBy(desc(request.id)).limit(SPAM_ROWS),
    ]);
    const all = [...open, ...junk];
    const ids = all.map((x) => x.p.id);

    const [messages, notes, versions, signed, work, progress, sentNeeds, touched, allChanges, signedLines, handovers, claims, files, byHand] = ids.length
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
          readWork(db, ids),
          db.select().from(phaseProgress).where(inArray(phaseProgress.projectId, ids)),
          db.select().from(needReceived).where(and(inArray(needReceived.projectId, ids), isNull(needReceived.crewId))),
          db.select({ projectId: audit.projectId, at: max(audit.at) }).from(audit).where(inArray(audit.projectId, ids)).groupBy(audit.projectId),
          readChanges(db, ids),
          readSignedLines(db, ids),
          db.select().from(handover).where(inArray(handover.projectId, ids)),
          db.select({ projectId: paymentClaim.projectId, by: paymentClaim.clientName, at: paymentClaim.at, number: invoice.number }).from(paymentClaim).innerJoin(invoice, eq(invoice.id, paymentClaim.invoiceId)).where(and(inArray(paymentClaim.projectId, ids), isNull(paymentClaim.checkedAt))),
          // never its bytes
          db
            .select({ id: attachment.id, messageId: attachment.messageId, name: attachment.name, kind: attachment.kind, seconds: attachment.seconds, peaks: attachment.peaks })
            .from(attachment)
            .where(and(inArray(attachment.projectId, ids), isNotNull(attachment.messageId)))
            .orderBy(asc(attachment.at), asc(attachment.id)),
          db.select({ projectId: audit.projectId, at: audit.at }).from(audit).where(and(inArray(audit.projectId, ids), sqlHanded)),
        ])
      : [[], [], [], [], new Map<string, Work>(), [], [], [], new Map<string, never[]>(), new Map<string, never[]>(), [], [], [], []];

    const items: InboxItem[] = [];
    const threads: Thread[] = [];
    for (const { r, p, contactName, contactEmail } of all) {
      const mine = messages.filter((x) => x.m.projectId === p.id);
      const sent = versions.filter((v) => v.projectId === p.id);
      const [version, reply] = [sent.at(-1), mine.findLast((x) => x.m.crewId)];
      const changes = allChanges.get(p.id) ?? [];
      const plan = work.get(p.id);
      const piecesOf = (messageId: number) => files.filter((f) => f.messageId === messageId).map(pieceOf);
      // what was left open when it closed is closed with it
      const closedAt = p.closedAt;
      const heard = mine.map((x) => x.m).filter((m) => !closedAt || m.at > closedAt);
      // everything of theirs that is still open; handing them the move says there is nothing
      const approvedAt = new Map(progress.flatMap((x) => (x.projectId === p.id && x.approvedAt ? [[x.phaseId, x.approvedAt] as const] : [])));
      const left = p.ball === "client" ? [] : unansweredIn(heard, answersElsewhere({ whole: [...sent, ...byHand.filter((x) => x.projectId === p.id)].map((x) => x.at), changes, work: plan, approvedAt }));
      // what is broken stays ours until we say it is mended, whatever we have answered: the worst of it first, then the oldest
      const byHandAt = byHand.filter((x) => x.projectId === p.id).map((x) => x.at.getTime());
      const broken = p.ball === "client" ? [] : heard.filter((m) => m.broken && !m.fixedAt && !byHandAt.some((at) => at >= m.at.getTime())).sort((a, b) => Number(b.blocking) - Number(a.blocking) || a.id - b.id);
      const problem = broken[0];
      const asked = problem ?? left.at(-1) ?? heard.findLast((m) => !m.crewId) ?? mine.findLast((x) => !x.m.crewId)?.m;
      // what they are waiting on: the last thing they wrote, or the request that started it
      const waiting = asked
        ? { id: `message-${asked.id}`, name: asked.clientName ?? contactName, body: asked.body || sentLine(piecesOf(asked.id)), at: asked.at }
        : r && { id: `request-${r.id}`, name: r.name, body: r.details, at: r.at };
      // a price answers what they asked; one whose email failed is on the Client page, where it can go again
      const priced = changes.flatMap((c) => (c.sentAtIso && c.state !== "withdrawn" ? [{ at: new Date(c.sentAtIso), deadAt: null }] : []))[0];
      // and our last answer to it, by whichever went later; a proposal they have signed got there, whatever became of its email
      const ours = [reply && { at: reply.m.at, deadAt: reply.deadAt }, version && { at: version.at, deadAt: signed.some((a) => a.projectId === p.id) ? null : version.deadAt }, priced]
        .filter((x) => x !== undefined)
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .at(-1);
      const unsent = Boolean(ours?.deadAt);
      // a project added by hand has nothing to answer until its client writes, or an email to them fails
      const phaseName = (id: string) => plan?.phases.find((x) => x.id === id)?.name ?? "a phase";
      const approvals = progress.flatMap((x) => (x.projectId === p.id && x.approvedAt ? [{ ...x, at: x.approvedAt }] : []));
      // what they said about the quote; a no is an empty one, with when they said it (lib/handover/load.ts)
      const over = handovers.find((x) => x.projectId === p.id);
      const quoted = over?.quoteApprovedAt ? { at: over.quoteApprovedAt, glyph: "done" as const, line: `${firstName(contactName)} approved the quote` } : over?.quoteAskedAt && over.quote === "" ? { at: over.quoteAskedAt, glyph: "closed" as const, line: `${firstName(contactName)} said no to the quote` } : undefined;
      // the newest thing they did that asks for no answer, while nobody in the crew has done anything since
      const who = firstName(contactName);
      const news = [
        ...approvals.filter((x) => !x.approvedCrew).map((x) => ({ at: x.at, glyph: "done" as const, line: `${who} approved ${phaseName(x.phaseId)}` })),
        ...sentNeeds.filter((x) => x.projectId === p.id).map((x) => ({ at: x.at, glyph: "waiting" as const, line: `${who} says ${plan?.needs.find((n) => n.id === x.needId)?.label ?? "it"} is sent` })),
        ...changes.flatMap((c) => (c.answered ? [{ at: new Date(c.answered.atIso), glyph: isAccepted(c) ? ("accepted" as const) : ("closed" as const), line: `${who} ${isAccepted(c) ? "accepted" : "said not now to"} ${c.title}` }] : [])),
        ...changes.flatMap((c) => (c.doneBy && c.doneAtIso ? [{ at: new Date(c.doneAtIso), glyph: "done" as const, line: `${firstName(c.doneBy)} said ${c.title} is right` }] : [])),
        ...claims.filter((x) => x.projectId === p.id).map((x) => ({ at: x.at, glyph: "waiting" as const, line: `${firstName(x.by)} says ${x.number ?? "an invoice"} is paid` })),
        ...(quoted ? [quoted] : []),
      ]
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .at(-1);
      const seenAt = touched.find((x) => x.projectId === p.id)?.at;
      const fresh = news && news.at >= lately && (!seenAt || news.at > seenAt) ? news : undefined;
      if (!waiting && !unsent && !fresh) continue;
      const settled = !unsent && !problem && (asked ? left.length === 0 : ours !== undefined && (!waiting || ours.at >= waiting.at));
      const told = fresh && (settled || !waiting) && !unsent ? fresh : undefined;
      const answered = settled && !told;
      const name = waiting?.name ?? contactName;
      // a project its client named from the returning-client link goes by that name
      const title = r?.chosenAt ? p.name : r?.company || r?.name || p.name;

      const entries: ThreadEntry[] = [];
      if (r) entries.push({ kind: "message", id: `request-${r.id}`, author: { name: r.name, initials: initials(r.name) }, crew: false, atIso: r.at.toISOString(), body: r.details, state: "sent" });
      for (const { m, name, initials: letters, doneAt, deadAt } of mine) {
        const from = { id: `message-${m.id}`, kind: "message" as const, atIso: m.at.toISOString(), body: m.body, pieces: piecesOf(m.id) };
        if (m.crewId) entries.push({ ...from, author: { name: name ?? "", initials: letters ?? "" }, crew: true, state: deadAt ? "failed" : doneAt ? "sent" : "sending", messageId: m.id });
        else {
          // a withdrawn price or a no leaves the message free to be priced again
          const c = changes.find((x) => x.messageId === m.id && x.state !== "withdrawn" && x.state !== "declined");
          const verdict = c && { state: "priced" as const, verdict: `Change, ${c.title}. ${changeLine(c, who)}` };
          entries.push({ ...from, author: { name: m.clientName ?? "", initials: initials(m.clientName ?? "") }, crew: false, state: "sent", ...verdict, anchor: m.kind === "changes" ? `Asks for changes${m.anchor ? `, ${m.anchor}` : ""}` : m.kind === "request" ? (m.anchor ?? "From the contact form") : (m.anchor ?? undefined) });
        }
      }
      for (const v of sent) {
        const text = `${v.name} sent ${v.number}, version ${v.version}, at ${formatRupees(v.totalPaise)}${v.deadAt ? ". Its email didn't go" : ""}`;
        entries.push({ kind: "event", id: `version-${v.id}`, glyph: v.deadAt ? "failed" : "proposal", text, atIso: v.at.toISOString() });
      }
      const acceptedBy = signed.find((a) => a.projectId === p.id);
      if (acceptedBy) entries.push({ kind: "event", id: `accepted-${p.id}`, glyph: "accepted", text: `${firstName(acceptedBy.name)} accepted ${version?.number ?? "it"}`, atIso: acceptedBy.at.toISOString() });
      for (const u of plan?.updates ?? []) entries.push({ kind: "update", id: `update-${u.id}`, health: u.health, phase: u.phase, body: u.body, author: { name: u.author, initials: u.initials }, atIso: u.atIso });
      for (const x of approvals) {
        const text = x.approvedCrew ? `${people.find((c) => c.id === x.approvedCrew)?.name ?? "We"} recorded that ${who} approved ${phaseName(x.phaseId)}` : `${who} approved ${phaseName(x.phaseId)}`;
        entries.push({ kind: "event", id: `approved-${p.id}-${x.phaseId}`, glyph: "done", text, atIso: x.at.toISOString() });
      }
      for (const c of changes) {
        const price = c.pricePaise === null ? "" : `, ${formatRupees(c.pricePaise)}`;
        const failed = c.mailed === "failed" && c.state === "sent";
        if (c.sentAtIso) entries.push({ kind: "event", id: `change-${c.id}`, glyph: failed ? "failed" : "proposal", text: `${c.by.name} sent a price for ${c.title}${price}${failed ? ". Its email didn't go" : ""}`, atIso: c.sentAtIso });
        if (c.answered) entries.push({ kind: "event", id: `answer-${c.id}`, glyph: isAccepted(c) ? "accepted" : "closed", text: `${firstName(c.answered.by)} ${isAccepted(c) ? "accepted" : "said not now to"} ${c.title}`, atIso: c.answered.atIso });
      }
      if (over?.sentAt) entries.push({ kind: "event", id: `handover-${p.id}`, glyph: "done", text: `${people.find((c) => c.id === over.sentBy)?.name ?? "We"} sent the handover`, atIso: over.sentAt.toISOString() });
      if (quoted) entries.push({ kind: "event", id: `quote-${p.id}`, glyph: quoted.glyph, text: quoted.line, atIso: quoted.at.toISOString() });
      for (const { n, name, initials: letters } of notes.filter((x) => x.n.projectId === p.id)) {
        entries.push({ kind: "note", id: `note-${n.id}`, author: { name, initials: letters }, atIso: n.at.toISOString(), body: n.body, state: "sent" });
      }
      entries.sort((a, b) => a.atIso.localeCompare(b.atIso));

      const spam = Boolean(r?.spamAt);
      const lines = signedLines.get(p.id);
      const ends = plan ? endMove(plan, 1) : null;
      items.push({
        id: p.id,
        kind: told ? "event" : asked ? "message" : "request",
        ownerId: people.some((x) => x.id === p.ownerId) ? p.ownerId : null,
        sender: { name, initials: initials(name) },
        title,
        ...(told && { glyph: told.glyph }),
        line: told ? told.line : summaryOf(waiting?.body ?? p.summary),
        receivedIso: (told?.at ?? waiting?.at ?? ours?.at ?? p.createdAt).toISOString(),
        // they were told when they would hear, and it stops counting once we have answered
        replyByIso: problem && left.some((m) => m.id === problem.id) ? eveningEnds(hearBy(problem.at, problem.blocking)).toISOString() : null,
        ...(problem && { broken: { messageId: problem.id, blocking: problem.blocking } }),
        asks: Boolean(asked) && !told,
        threadId: p.id,
        messageId: waiting?.id,
        spam,
        answered,
        unsent,
        stored: { projectId: p.id, requestId: r?.id ?? null, unopened: Boolean(r && !r.openedAt), rev: p.rev, email: contactEmail ?? r?.email ?? "", lastMessageId: reply?.m.id ?? null },
      });
      threads.push({ id: p.id, title, label: spam ? "Spam" : plan?.startedIso ? "Work" : version ? `Proposal ${version.number}` : asked ? "Message" : "New request", basis: [], signed: lines && { lines, ends: ends && { phase: ends.phase, endIso: ends.fromIso } }, pipelineId: spam ? undefined : p.id, entries });
    }
    return { items, threads, crew: people, nowIso: now.toISOString(), live: true };
  });
});
