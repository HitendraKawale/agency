// A returning client says where their new /contact request belongs, from the link they are emailed (lib/jobs/choose.ts,
// lib/requests/link.ts): one of their open projects, or a new project with a name they give it. /request/<token> reads
// the choice (`readChoice`, which changes nothing) and its press writes it.
//
// Added to project X: a client message (kind "request") is written on X, which makes the move ours and reopens it if we
// had paused it for silence, as a /c message does; then the new project, its request and its activity are removed. It is
// removed, not closed, because every loader expects one request per project, and a closed one would sit in the Pipeline
// and count in Analytics as a request that came to nothing. It is only removed while nobody in the crew has touched it:
// anything that points at it (a note, a reply, a proposal, an audit row) refuses the removal, and the crew's decision
// stands. Their words are quoted in X's activity, since the audit only records the crew.
//
// Named: the new project takes the name, and the link is spent (`request.chosen_at`).
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { isSilent, wake } from "@/lib/chase/wake";
import type { Database } from "@/lib/db/db";
import { activity, client, crew, message, note, outbox, project, referralCut, proposal, request } from "@/lib/db/schema";
import { firstName, istDate, shortDate } from "@/lib/platform/format";
import { personOn } from "@/lib/projects/people";
import { lockProject, moveTo, refused, transact, type Outcome } from "@/lib/projects/transact";
import { readChooseToken } from "./link";
import { initials, type Tx } from "./save";

/** The longest name a project can be given here: the Pipeline's own column. */
export const MAX_NAME = 80;

/** One of their projects, as the email's tile and the page's line show it. `icon` is its hash (lib/icons/store.ts), null for the neutral tile. */
export type Offer = { id: string; name: string; fact: string; icon: string | null };

export type Choice =
  /** the link is fine: what they wrote, what they can pick, and the new project's icon */
  | { kind: "pick"; name: string; first: string; wrote: string; offers: Offer[]; icon: string | null }
  /** a link we didn't make, or one more than 7 days old */
  | { kind: "bad" }
  /** used already: added to a project, or named */
  | { kind: "spent"; first: string | null }
  /** the crew has it; `by` replied, when someone did */
  | { kind: "handled"; first: string; by: string | null };

type Reader = Pick<Database, "select">;

/** What the client wrote, as the page's faded line: its first sentence, cut at a word to about 56 characters, two lines of big type. */
export const firstLine = (details: string) => {
  const line = (details.trim().split("\n")[0] ?? "").trim();
  const sentence = /^(.{12,}?[.?!])(\s|$)/.exec(line)?.[1] ?? line;
  if (sentence.length <= 56) return sentence;
  const cut = sentence.slice(0, 56);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 28)).replace(/[\s,.;:]+$/, "")}…`;
};

/** A summary short enough for a tile's one line: its first sentence when that fits, else cut at a word. */
function brief(summary: string): string {
  const text = summary.replace(/…$/, "").trim();
  const sentence = /^(.{8,48}?[.?!])(\s|$)/.exec(text)?.[1];
  if (sentence) return sentence;
  if (text.length <= 48) return text;
  return `${text.slice(0, Math.max(text.slice(0, 48).lastIndexOf(" "), 24)).replace(/[\s,.;:]+$/, "")}…`;
}

/**
 * The fact that tells their projects apart, on India's calendar: when it went live or started, and who has it. One that
 * hasn't started is told by what it is about, which says more than the day it was asked for.
 */
function factOf(p: Pick<typeof project.$inferSelect, "launchedOn" | "startedAt" | "createdAt" | "summary">, owner: string | null) {
  if (!p.launchedOn && !p.startedAt && p.summary) return brief(p.summary);
  const when = p.launchedOn ? `Live since ${shortDate(p.launchedOn)}` : p.startedAt ? `Started ${shortDate(istDate(p.startedAt))}` : `Asked for ${shortDate(istDate(p.createdAt))}`;
  return owner ? `${when}, with ${firstName(owner)}` : when;
}

/**
 * The client's other projects that take an answer, newest first: not closed, not paused by the crew (one we paused for
 * silence still takes their answer, and adding to it opens it again), and not ones whose request was spam.
 */
export async function offersFor(db: Reader, clientId: string, except: string, email?: string): Promise<Offer[]> {
  const rows = await db
    .select({ p: project, owner: crew.name, spamAt: request.spamAt })
    .from(project)
    .leftJoin(crew, eq(crew.id, project.ownerId))
    .leftJoin(request, eq(request.projectId, project.id))
    .where(and(eq(project.clientId, clientId), isNull(project.closedAt)))
    .orderBy(desc(project.createdAt));
  const open: typeof rows = [];
  for (const r of rows) if (r.p.id !== except && !r.spamAt && (!r.p.pausedAt || (await isSilent(db, r.p)))) open.push(r);
  // someone the contact added sees only the projects they were added to, never the rest of the client's
  const contact = email ? (await db.select({ email: client.contactEmail }).from(client).where(eq(client.id, clientId)))[0]?.email : undefined;
  if (email && contact?.trim().toLowerCase() !== email.trim().toLowerCase()) {
    const mine = [];
    for (const r of open) if (await personOn(db, r.p.id, email)) mine.push(r);
    open.splice(0, open.length, ...mine);
  }
  // two projects with one name (older requests took the client's) are told apart by what they are about
  const twice = (name: string) => open.filter((r) => r.p.name === name).length > 1;
  return open.map((r) => ({ id: r.p.id, name: r.p.name, fact: twice(r.p.name) && r.p.summary ? brief(r.p.summary) : factOf(r.p, r.owner), icon: r.p.icon }));

}

/** Whether the crew has done anything on the new project: taken, paused, closed, edited, replied, noted, priced or marked spam. */
async function handledBy(db: Reader, p: typeof project.$inferSelect, spamAt: Date | null): Promise<{ handled: boolean; by: string | null }> {
  const [replied] = await db.select({ by: crew.name }).from(message).innerJoin(crew, eq(crew.id, message.crewId)).where(eq(message.projectId, p.id)).orderBy(asc(message.id)).limit(1);
  const [noted] = await db.select({ id: note.id }).from(note).where(eq(note.projectId, p.id)).limit(1);
  const [priced] = await db.select({ id: proposal.projectId }).from(proposal).where(eq(proposal.projectId, p.id)).limit(1);
  const handled = Boolean(replied || noted || priced || spamAt || p.ownerId || p.closedAt || p.pausedAt || p.rev > 0);
  return { handled, by: replied?.by ?? null };
}

/** What `token` lets its holder do at `now`. Changes nothing. */
export async function readChoice(db: Reader, token: string, now: Date): Promise<Choice> {
  const link = readChooseToken(token, now);
  if (!link) return { kind: "bad" };
  const [row] = await db.select({ r: request, p: project }).from(request).innerJoin(project, eq(project.id, request.projectId)).where(eq(request.id, link.requestId));
  if (!row || row.r.email.trim().toLowerCase() !== link.email) return { kind: "spent", first: null };
  const first = firstName(row.r.name);
  if (row.r.chosenAt) return { kind: "spent", first };
  if (row.r.spamAt) return { kind: "bad" };
  const { handled, by } = await handledBy(db, row.p, row.r.spamAt);
  const offers = await offersFor(db, row.p.clientId, row.p.id, row.r.email);
  // naming stays open while the crew works on it; adding it elsewhere doesn't
  if (handled && offers.length === 0) return { kind: "handled", first, by };
  return { kind: "pick", name: row.r.name, first, wrote: firstLine(row.r.details), offers: handled ? [] : offers, icon: row.p.icon };
}

type Found = { r: typeof request.$inferSelect; p: typeof project.$inferSelect; first: string };

/** The link's request and its project, locked, or why not. */
async function found(tx: Tx, token: string, now: Date): Promise<Found | ReturnType<typeof refused>> {
  const link = readChooseToken(token, now);
  if (!link) return refused("This link has run out. Reply to our email and we'll sort it.");
  const [r] = await tx.select().from(request).where(eq(request.id, link.requestId)).for("update");
  if (!r || r.email.trim().toLowerCase() !== link.email || r.chosenAt) return refused("You've already answered this one.");
  if (r.spamAt) return refused("This link has run out. Reply to our email and we'll sort it.");
  const p = await lockProject(tx, r.projectId);
  if (!p) return refused("You've already answered this one.");
  return { r, p, first: firstName(r.name) };
}

const PG_FOREIGN_KEY = "23503";

/** Their request becomes a message on `projectId`, one of their open projects, and the project it made is removed. */
export const addRequestTo = Effect.fn("addRequestTo")(function* (input: { token: string; projectId: string; now?: Date }) {
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ to: string; owner: string | null }>> => {
    const f = await found(tx, input.token, now);
    if ("kind" in f) return f;
    const { r, p, first } = f;
    if ((await handledBy(tx, p, r.spamAt)).handled) return refused("We've already picked this one up, so it stays where it is.");
    const target = input.projectId === p.id ? null : await lockProject(tx, input.projectId);
    if (!target || target.clientId !== p.clientId) return refused("That isn't one of your projects.");
    if (target.closedAt || (target.pausedAt && !(await isSilent(tx, target)))) return refused(`${target.name} isn't open any more. Pick another, or make this something new.`);
    const [owner] = target.ownerId ? await tx.select({ name: crew.name }).from(crew).where(eq(crew.id, target.ownerId)) : [];

    // first the removal, which refuses if anything of the crew's points at it; inside its own savepoint, so a refusal writes nothing
    try {
      await tx.transaction(async (sp) => {
        // what they added from the request's own page (./follow.ts) goes along; anything of ours was refused above
        await sp.update(message).set({ projectId: target.id }).where(eq(message.projectId, p.id));
        await sp.delete(outbox).where(and(eq(outbox.key, `icon:${p.id}`), isNull(outbox.doneAt)));
        await sp.delete(activity).where(eq(activity.projectId, p.id));
        await sp.delete(request).where(eq(request.id, r.id));
        await sp.delete(referralCut).where(eq(referralCut.projectId, p.id));
          await sp.delete(project).where(eq(project.id, p.id));
      });
    } catch (e) {
      const code = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code;
      if (code === PG_FOREIGN_KEY) return refused("We've already picked this one up, so it stays where it is.");
      throw e;
    }

    await tx.insert(message).values({ projectId: target.id, clientName: r.name, kind: "request", anchor: null, body: r.details, at: now });
    await tx.update(project).set({ ...moveTo("us", now), rev: target.rev + 1 }).where(eq(project.id, target.id));
    const quote = r.details.length > 280 ? `${r.details.slice(0, 279)}…` : r.details;
    await tx.insert(activity).values({ projectId: target.id, initials: initials(r.name), text: `${first} added a request from the contact form`, quote, at: now });
    await wake(tx, target, r.name, now);
    return { kind: "done", to: target.name, owner: owner?.name ?? null };
  });
});

/** Their request stays a project of its own, called `name`. */
export const nameRequest = Effect.fn("nameRequest")(function* (input: { token: string; name: string; now?: Date }) {
  const now = input.now ?? new Date();
  const name = input.name.trim().replace(/\s+/g, " ");
  return yield* transact(async (tx): Promise<Outcome<{ name: string }>> => {
    if (!name || name.length > MAX_NAME) return refused(`A name is 1 to ${MAX_NAME} characters.`);
    const f = await found(tx, input.token, now);
    if ("kind" in f) return f;
    const { r, p, first } = f;
    await tx.update(project).set({ name }).where(eq(project.id, p.id));
    await tx.update(request).set({ chosenAt: now }).where(eq(request.id, r.id));
    await tx.insert(activity).values({ projectId: p.id, initials: initials(r.name), text: `${first} named it ${name}`, at: now });
    return { kind: "done", name };
  });
});

/** The activity line the choose email leaves on the new project once it has gone, so nobody closes it while they decide. */
export const askedLine = (name: string) => `We asked ${firstName(name)} which project it's for`;
