// Everything that happens to a proposal, each as one transaction. The crew: start a draft, save it as it is typed,
// send it as the next version, take that back within 10 seconds. The client: ask a question or for changes, and
// sign. The project is locked in each, so sending a version and signing the one before it can't both happen.
//
// A sent version is never changed. What the client can do is checked here, whatever the page showed: only the
// project's contact, signed in with that address, and only while the project is shared and open.
import { and, desc, eq, sql } from "drizzle-orm";
import { Effect } from "effect";
import { acceptance, activity, audit, client, crew, message, project, proposal, proposalVersion } from "@/lib/db/schema";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { addDays, firstName, formatRupees, istDate } from "@/lib/platform/format";
import type { Editor } from "@/lib/projects/edit";
import { lockProject, refused, secondsSince, transact, type Outcome } from "@/lib/projects/transact";
import { initials, type Tx } from "@/lib/requests/save";
import { nextNumber, planTotal, problems, span, starter, total, usualValidity, type Content, type Plan } from "./content";
import { readSaid, versionKey } from "./load";
import { canAccept } from "./moment";

export const MAX_NOTE = 1500;
export const MAX_ASK = 2000;

type Project = typeof project.$inferSelect;

/** Why nothing about this project's proposal can change now, or null when it can. */
async function settled(tx: Tx, p: Project): Promise<string | null> {
  if (p.closedAt) return `${p.id} is closed`;
  if (p.pausedAt) return `${p.id} is paused`;
  const [a] = await tx.select({ projectId: acceptance.projectId }).from(acceptance).where(eq(acceptance.projectId, p.id));
  return a ? `${p.id}'s proposal is signed` : null;
}

const newest = async (tx: Tx, projectId: string) => {
  const [v] = await tx.select().from(proposalVersion).where(eq(proposalVersion.projectId, projectId)).orderBy(desc(proposalVersion.version)).limit(1);
  return v ?? null;
};

/** Start the next version's draft: the usual outline the first time, titled with the project's summary when that isn't cut short; a copy of the last version after that. Starting one that exists changes nothing. */
export const startDraft = Effect.fn("startDraft")(function* (input: { projectId: string; by: Editor; now?: Date }) {
  const { projectId, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const done = await settled(tx, p);
    if (done) return refused(done);
    const [existing] = await tx.select({ draftAt: proposal.draftAt }).from(proposal).where(eq(proposal.projectId, projectId));
    if (existing?.draftAt) return { kind: "done" };

    const last = await newest(tx, projectId);
    const draft: Content = { ...(last?.content ?? starter(p.summary.endsWith("…") ? "" : p.summary)), validUntilIso: usualValidity(istDate(now)) };
    const saved = { draft, draftBy: by.id, draftAt: now };
    if (existing) {
      await tx.update(proposal).set({ ...saved, draftRev: sql`${proposal.draftRev} + 1` }).where(eq(proposal.projectId, projectId));
    } else {
      // one at a time, so two proposals started together don't pick the same number
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('proposal-number'))`);
      const [c] = await tx.select({ name: client.name }).from(client).where(eq(client.id, p.clientId));
      const taken = await tx.select({ number: proposal.number }).from(proposal);
      await tx.insert(proposal).values({ projectId, number: nextNumber(c?.name ?? p.name, taken.map((t) => t.number)), createdAt: now, ...saved });
    }
    await tx.insert(activity).values({ projectId, initials: by.initials, text: last ? `${by.name} started version ${last.version + 1} of the proposal` : `${by.name} started the proposal`, at: now });
    return { kind: "done" };
  });
});

/** Save the draft, if it is still the one `by` was editing (`draftRev`). Returns the new rev for the next save. */
export const saveDraft = Effect.fn("saveDraft")(function* (input: { projectId: string; draftRev: number; content: Content; by: Editor; now?: Date }) {
  const { projectId, draftRev, content, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ draftRev: number }>> => {
    const [d] = await tx
      .select({ rev: proposal.draftRev, at: proposal.draftAt, by: crew.name })
      .from(proposal)
      .leftJoin(crew, eq(crew.id, proposal.draftBy))
      .where(eq(proposal.projectId, projectId))
      .for("update", { of: proposal });
    if (!d) return refused(`${projectId} has no proposal`);
    // someone saved it, sent it or took it back since
    if (d.rev !== draftRev || !d.at) return { kind: "stale", by: d.at ? d.by : null, secondsAgo: d.at ? secondsSince(d.at, now) : null };
    await tx.update(proposal).set({ draft: content, draftRev: draftRev + 1, draftBy: by.id, draftAt: now }).where(eq(proposal.projectId, projectId));
    return { kind: "done", draftRev: draftRev + 1 };
  });
});

const projectState = (p: Pick<Project, "ownerId" | "ball" | "valuePaise" | "dueOn" | "sharedAt">) => ({ ownerId: p.ownerId, ball: p.ball, valuePaise: p.valuePaise, dueOn: p.dueOn, sharedAt: p.sharedAt?.toISOString() ?? null });

/**
 * Send the draft as the next version: frozen from here on, and emailed 10 seconds later. The project is shared with
 * the client if it wasn't, waits on them, is worth the version's price and is due on its date.
 */
export const sendProposal = Effect.fn("sendProposal")(function* (input: { projectId: string; draftRev: number; note: string; by: Editor; now?: Date }) {
  const { projectId, draftRev, by } = input;
  const note = input.note.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ version: number }>> => {
    if (note.length > MAX_NOTE) return refused(`the note is at most ${MAX_NOTE} characters`);
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const done = await settled(tx, p);
    if (done) return refused(done);
    const [d] = await tx.select({ d: proposal, by: crew.name }).from(proposal).leftJoin(crew, eq(crew.id, proposal.draftBy)).where(eq(proposal.projectId, projectId)).for("update", { of: proposal });
    if (!d) return refused(`${projectId} has no proposal`);
    const content = d.d.draft;
    if (!content || d.d.draftRev !== draftRev) return { kind: "stale", by: content ? d.by : null, secondsAgo: content && d.d.draftAt ? secondsSince(d.d.draftAt, now) : null };
    const [missing] = problems(content, istDate(now));
    if (missing) return refused(`not ready: ${missing.text}`);
    if (!content.validUntilIso) return refused("not ready: no date");
    const [c] = await tx.select({ name: client.contactName, email: client.contactEmail }).from(client).where(eq(client.id, p.clientId));
    if (!c?.email) return refused(`${projectId} has no contact email`);
    // the client answers the email to this address, so there has to be one
    const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
    if (!me?.email) return refused(`${by.id} has no address for the answer to go to`);

    const version = ((await newest(tx, projectId))?.version ?? 0) + 1;
    const [v] = await tx.insert(proposalVersion).values({ projectId, version, content, totalPaise: total(content), validUntil: content.validUntilIso, note, sentBy: by.id, sentAt: now }).returning({ id: proposalVersion.id });
    if (!v) throw new Error("the version insert returned nothing");
    await tx.update(proposal).set({ draft: null, draftAt: null, draftRev: draftRev + 1 }).where(eq(proposal.projectId, projectId));
    const state = { ownerId: p.ownerId ?? by.id, ball: "client" as const, valuePaise: total(content), dueOn: content.validUntilIso, sharedAt: p.sharedAt ?? now };
    await tx.update(project).set({ ...state, rev: p.rev + 1 }).where(eq(project.id, projectId));
    await tx.insert(activity).values({ projectId, initials: by.initials, text: `${by.name} sent version ${version} of the proposal to ${firstName(c.name)}`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "send proposal", before: projectState(p), after: { ...projectState(state), versionId: v.id, rev: p.rev + 1 }, at: now });
    await enqueue(tx, { kind: "proposal", key: versionKey(v.id), payload: { versionId: v.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", version };
  });
});

/**
 * Take back `by`'s own version before its email goes: it becomes the draft again, and the project goes back to how it
 * was if nobody has changed it since. Refused once the client can see it.
 */
export const undoSend = Effect.fn("undoSend")(function* (input: { projectId: string; version: number; by: Editor; now?: Date }) {
  const { projectId, version, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const [v] = p ? await tx.select().from(proposalVersion).where(and(eq(proposalVersion.projectId, projectId), eq(proposalVersion.version, version), eq(proposalVersion.sentBy, by.id))) : [];
    if (!p || !v) return refused(`no version ${version} of ${projectId} sent by ${by.id}`);
    // the client sees it from here on (lib/db/portal.ts), even while its email waits for the next tick. Taking it back now would
    // let another take its number, and the client sign that one while still reading this
    if (now.getTime() - v.sentAt.getTime() >= UNDO_MS) return refused(`version ${version} has gone`);
    const done = await settled(tx, p);
    if (done) return refused(done);
    const [d] = await tx.select({ draftAt: proposal.draftAt }).from(proposal).where(eq(proposal.projectId, projectId)).for("update");
    if (d?.draftAt) return refused("the next version has been started");
    if (!(await stopJob(tx, versionKey(v.id)))) return refused(`version ${version} has gone`);

    await tx.delete(proposalVersion).where(eq(proposalVersion.id, v.id));
    await tx.update(proposal).set({ draft: v.content, draftBy: by.id, draftAt: now, draftRev: sql`${proposal.draftRev} + 1` }).where(eq(proposal.projectId, projectId));
    await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, v.sentAt), eq(activity.initials, by.initials)));
    const [sent] = await tx.select({ before: audit.before, after: audit.after }).from(audit).where(and(eq(audit.projectId, projectId), eq(audit.action, "send proposal"), sql`${audit.after}->>'versionId' = ${String(v.id)}`));
    const was = sent?.after.rev === p.rev ? sent.before : null;
    const restored = was
      ? {
          ownerId: typeof was.ownerId === "string" ? was.ownerId : null,
          ball: was.ball === "client" ? ("client" as const) : ("us" as const),
          valuePaise: typeof was.valuePaise === "number" ? was.valuePaise : null,
          dueOn: typeof was.dueOn === "string" ? was.dueOn : p.dueOn,
          sharedAt: typeof was.sharedAt === "string" ? new Date(was.sharedAt) : null,
        }
      : p;
    const { ownerId, ball, valuePaise, dueOn, sharedAt } = restored;
    await tx.update(project).set({ ownerId, ball, valuePaise, dueOn, sharedAt, rev: p.rev + 1 }).where(eq(project.id, projectId));
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "undo send proposal", before: projectState(p), after: projectState(restored), at: now });
    return { kind: "done" };
  });
});

/** Email a version again after its email failed, to the contact's address as it is now. */
export const resendProposal = Effect.fn("resendProposal")(function* (input: { projectId: string; version: number; by: Editor; now?: Date }) {
  const { projectId, version, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [v] = await tx.select({ id: proposalVersion.id }).from(proposalVersion).where(and(eq(proposalVersion.projectId, projectId), eq(proposalVersion.version, version)));
    if (!v) return refused(`no version ${version} of ${projectId}`);
    if (!(await reviveJob(tx, versionKey(v.id), now))) return refused(`version ${version}'s email hasn't failed`);
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "resend proposal", before: {}, after: { version }, at: now });
    return { kind: "done" };
  });
});

/** The project, its newest version and its contact, when `email` is that contact and the project is theirs to answer. */
async function theirs(tx: Tx, projectId: string, email: string) {
  const p = await lockProject(tx, projectId);
  if (!p?.sharedAt) return refused(`${projectId} isn't shared`);
  const [c] = await tx.select({ name: client.contactName, email: client.contactEmail }).from(client).where(eq(client.id, p.clientId));
  if (!c?.email || c.email.trim().toLowerCase() !== email.trim().toLowerCase()) return refused(`${projectId} isn't this client's`);
  const done = await settled(tx, p);
  if (done) return refused(done);
  const v = await newest(tx, projectId);
  if (!v) return refused(`${projectId} has no proposal to answer`);
  return { kind: "theirs" as const, p, v, contact: c.name };
}

/** The client asks something, or asks for changes, about the proposal they have. It lands in the Inbox and the move is ours. */
export const askAbout = Effect.fn("askAbout")(function* (input: { projectId: string; email: string; kind: "question" | "changes"; anchor: string | null; body: string; now?: Date }) {
  const { projectId, email, kind, anchor } = input;
  const body = input.body.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ messageId: number }>> => {
    if (!body || body.length > MAX_ASK) return refused(`a message is 1 to ${MAX_ASK} characters`);
    const found = await theirs(tx, projectId, email);
    if (found.kind !== "theirs") return found;
    const { p, contact } = found;
    const [m] = await tx.insert(message).values({ projectId, clientName: contact, kind, anchor, body, at: now }).returning({ id: message.id });
    if (!m) throw new Error("the message insert returned nothing");
    await tx.update(project).set({ ball: "us", rev: p.rev + 1 }).where(eq(project.id, projectId));
    await tx.insert(activity).values({ projectId, initials: initials(contact), text: `${firstName(contact)} ${kind === "changes" ? "asked for changes to the proposal" : "asked about the proposal"}`, quote: body.length > 280 ? `${body.slice(0, 279)}…` : body, at: now });
    return { kind: "done", messageId: m.id };
  });
});

/** What the signing pad draws: moves and lines, and nothing else, since it is drawn again on the page. */
export const SIGNATURE = /^M[\d.]+ [\d.]+(?: ?[ML][\d.]+ [\d.]+)+$/;
export const MAX_SIGNATURE = 40_000;

/** The client signs version `version` at the price they picked. It locks everything: no draft, no other version, no second signature. */
export const acceptProposal = Effect.fn("acceptProposal")(function* (input: {
  projectId: string;
  email: string;
  version: number;
  plan: Plan;
  signerName: string;
  company: string;
  poNumber: string;
  signature: string;
  now?: Date;
}) {
  const { projectId, email, version, plan, signature } = input;
  const [signerName, company, poNumber] = [input.signerName, input.company, input.poNumber].map((s) => s.trim()) as [string, string, string];
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if (!signerName || !company) return refused("a name and a company are needed");
    if (signature.length > MAX_SIGNATURE || !SIGNATURE.test(signature)) return refused("no signature");
    const found = await theirs(tx, projectId, email);
    if (found.kind !== "theirs") return found;
    const { p, v } = found;
    // we sent a newer one while this one was open
    if (v.version !== version) return { kind: "stale", by: null, secondsAgo: null };
    const todayIso = istDate(now);
    const said = await readSaid(tx, projectId);
    const turns = said.filter((m) => m.atIso > v.sentAt.toISOString()).map((m) => ({ from: m.from, dayIso: istDate(new Date(m.atIso)) }));
    if (!canAccept({ accepted: false, stopped: false, version, untilIso: v.validUntil, turns, todayIso })) return refused(`version ${version} ended on ${v.validUntil}`);
    if (plan === "monthly" && !v.content.monthly) return refused("there is no monthly price");

    const pricePaise = plan === "monthly" && v.content.monthly ? v.content.monthly.pricePaise : total(v.content);
    await tx.insert(acceptance).values({ projectId, versionId: v.id, plan, pricePaise, signerName, company, poNumber: poNumber || null, signature, email: email.trim().toLowerCase(), at: now });
    await tx.update(proposal).set({ draft: null, draftAt: null, draftRev: sql`${proposal.draftRev} + 1` }).where(eq(proposal.projectId, projectId));
    // a monthly plan counts in the Pipeline as the shortest run they agreed to
    const { startIso } = span(v.content);
    await tx
      .update(project)
      .set({ ball: "us", valuePaise: planTotal(v.content, plan), dueOn: startIso && startIso > todayIso ? startIso : addDays(todayIso, 1), rev: p.rev + 1 })
      .where(eq(project.id, projectId));
    await tx.insert(activity).values({
      projectId,
      initials: initials(signerName),
      text: `${firstName(signerName)} accepted version ${version}, ${formatRupees(pricePaise)}${plan === "monthly" ? " a month" : ""}`,
      at: now,
    });
    return { kind: "done" };
  });
});
