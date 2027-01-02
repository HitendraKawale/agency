// A request's own page, /request/<follow token>: what whoever sent it can see of where it is, and add to it, with no sign-in.
// The token is the permission (./link.ts), so this says only what is theirs to know: their words, who in the crew opened it,
// what we wrote back once it can't be undone, and the day we answer by. Nothing here says a request was marked spam. Once a
// proposal is out the page only points to /c, which has a sign-in.
//
// Opening it is the crew's side (`openRequest`): the first of us to open the request in the Inbox is who the page names.
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { isSilent, wake } from "@/lib/chase/wake";
import { styleOf, type PassStyle } from "@/lib/crew/pass";
import type { Database } from "@/lib/db/db";
import { activity, crew, message, project, proposalVersion, request } from "@/lib/db/schema";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { firstName } from "@/lib/platform/format";
import { lockProject, moveTo, refused, transact, type Outcome } from "@/lib/projects/transact";
import { readFollowToken } from "./link";
import { answerBy } from "./promise";
import { initials } from "./save";

export const MAX_ADD = 2000;
/** How many times someone can add to one request from its page. */
const MAX_ADDS = 20;

/** A crew member as the page shows them: their card, and nothing else about them. */
export type Reader = { first: string; name: string; title: string; city: string; style: PassStyle };
export type Line = { id: number; from: "us" | "them"; name: string; body: string; atIso: string };
/** sent: nobody has opened it. reading: someone has. wrote: our words were last. answered: theirs were, after ours. */
export type FollowState = "sent" | "reading" | "wrote" | "answered" | "proposal" | "closed";
export type Followed = {
  state: FollowState;
  first: string;
  wrote: string;
  sentIso: string;
  openedIso: string | null;
  /** `YYYY-MM-DD`, or null on a request from before we promised a day */
  answerByIso: string | null;
  reader: Reader | null;
  /** what was written since, oldest first */
  said: Line[];
  /** the project in /c, once there is a proposal to read there */
  projectId: string | null;
};

type Reads = Pick<Database, "select">;

/** What the follow link `token` shows at `now`, or null when it isn't ours or the request is gone. */
export async function readFollowed(db: Reads, token: string, now: Date): Promise<Followed | null> {
  const id = readFollowToken(token);
  if (id === null) return null;
  const [row] = await db.select({ r: request, p: project }).from(request).innerJoin(project, eq(project.id, request.projectId)).where(eq(request.id, id));
  if (!row || row.p.deletedAt) return null;
  const { r, p } = row;
  // until its 10 seconds are up, what one of us sent can still be taken back
  const settled = (at: Date) => now.getTime() - at.getTime() >= UNDO_MS;
  const [written, versions] = await Promise.all([
    db.select({ id: message.id, crewId: message.crewId, clientName: message.clientName, crewName: crew.name, body: message.body, at: message.at }).from(message).leftJoin(crew, eq(crew.id, message.crewId)).where(eq(message.projectId, p.id)).orderBy(asc(message.id)),
    db.select({ sentAt: proposalVersion.sentAt }).from(proposalVersion).where(eq(proposalVersion.projectId, p.id)),
  ]);
  const proposed = Boolean(p.sharedAt) && versions.some((v) => settled(v.sentAt));
  const shown = proposed ? [] : written.filter((m) => !m.crewId || settled(m.at));
  const last = shown.at(-1);
  const replied = shown.findLast((m) => m.crewId);
  const closed = p.closedAt !== null;
  const state: FollowState = closed ? "closed" : proposed ? "proposal" : last?.crewId ? "wrote" : replied ? "answered" : r.openedAt ? "reading" : "sent";

  // whoever wrote last, else whoever has it, else whoever opened it
  const who = replied?.crewId ?? p.ownerId ?? r.openedBy;
  const [c] = who ? await db.select({ name: crew.name, title: crew.title, city: crew.city, pass: crew.pass }).from(crew).where(eq(crew.id, who)) : [];
  return {
    state,
    first: firstName(r.name),
    wrote: r.details,
    sentIso: r.at.toISOString(),
    openedIso: r.openedAt?.toISOString() ?? null,
    answerByIso: r.answerBy,
    reader: c ? { first: firstName(c.name), name: c.name, title: c.title ?? "", city: c.city ?? "", style: styleOf(c.pass, c.name) } : null,
    said: shown.map((m) => ({ id: m.id, from: m.crewId ? "us" : "them", name: firstName(m.crewName ?? m.clientName ?? r.name), body: m.body, atIso: m.at.toISOString() })),
    projectId: proposed ? p.id : null,
  };
}

/**
 * Add to a request from its page: more to go on, or the answer to what we asked. It is a client message like any other, so the
 * Inbox has it. An answer to us starts a new day to hear back by. The project's `rev` stays, because adding isn't the crew's
 * doing and the returning-client link (./choose.ts) asks whether the crew has done anything.
 */
export const addToRequest = Effect.fn("addToRequest")(function* (input: { token: string; body: string; now?: Date }) {
  const now = input.now ?? new Date();
  const body = input.body.trim();
  return yield* transact(async (tx): Promise<Outcome<{ messageId: number }>> => {
    if (!body) return refused("Write something first.");
    if (body.length > MAX_ADD) return refused(`That's over ${MAX_ADD} characters. Send it in two parts.`);
    const id = readFollowToken(input.token);
    const [r] = id === null ? [] : await tx.select().from(request).where(eq(request.id, id));
    const p = r && (await lockProject(tx, r.projectId));
    if (!r || !p || p.deletedAt) return refused("This request isn't here any more. Reply to our email instead.");
    if (p.closedAt) return refused("This request is closed. Reply to our email and we'll open it again.");
    const [sent] = await tx.select({ id: proposalVersion.id }).from(proposalVersion).where(eq(proposalVersion.projectId, p.id)).limit(1);
    if (sent) return refused("Your proposal is out, so write to us from there.");
    const before = await tx.select({ crewId: message.crewId }).from(message).where(eq(message.projectId, p.id)).orderBy(asc(message.id));
    const [adds] = await tx.select({ n: count() }).from(message).where(and(eq(message.projectId, p.id), isNull(message.crewId)));
    if ((adds?.n ?? 0) >= MAX_ADDS) return refused("That's a lot for one page. Reply to our email with the rest.");

    const silent = await isSilent(tx, p);
    const [m] = await tx.insert(message).values({ projectId: p.id, clientName: r.name, kind: "request", anchor: "From their request page", body, at: now }).returning({ id: message.id });
    if (!m) throw new Error("the message insert returned nothing");
    await tx.update(project).set(moveTo("us", now)).where(eq(project.id, p.id));
    const answers = before.at(-1)?.crewId != null;
    if (answers) await tx.update(request).set({ answerBy: answerBy(now) }).where(eq(request.id, r.id));
    await tx.insert(activity).values({ projectId: p.id, initials: initials(r.name), text: `${firstName(r.name)} ${answers ? "answered" : "added to the request"}`, quote: body.length > 280 ? `${body.slice(0, 279)}…` : body, at: now });
    if (silent) await wake(tx, p, r.name, now);
    return { kind: "done", messageId: m.id };
  });
});

/** Crew member `crewId` opened request `requestId` in the Inbox. Only the first counts; it changes nothing else. */
export const openRequest = Effect.fn("openRequest")(function* (input: { requestId: number; crewId: string; now?: Date }) {
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ first: boolean }>> => {
    const rows = await tx.update(request).set({ openedAt: now, openedBy: input.crewId }).where(and(eq(request.id, input.requestId), isNull(request.openedAt), isNull(request.spamAt))).returning({ id: request.id });
    return { kind: "done", first: rows.length > 0 };
  });
});
