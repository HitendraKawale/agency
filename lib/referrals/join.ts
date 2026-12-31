// The private link a referrer joins with: the crew makes it and sends it however they like, and whoever it was sent to
// types their email and a code on /refer/<token>. That proves the address, which becomes the referrer's, and they are in.
//
// The token is the row's id signed with BETTER_AUTH_SECRET, so it is stored nowhere and copying it again gives the same
// one. It works while the referrer has no email and hasn't ended, once, for 14 days. Typing an address on it sets a cookie
// with the token (app/(platform)/refer/[token]/actions.ts): only a browser holding that cookie gets a code or an account
// by it (lib/auth/auth.ts), and joining happens as the session is made, so nobody is ever signed in as nobody.
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import type { Database } from "@/lib/db/db";
import { activity, audit, client, crew, project, referrer, referrerLink } from "@/lib/db/schema";
import { enqueue, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import type { Editor } from "@/lib/projects/edit";
import { refused, transact, type Outcome } from "@/lib/projects/transact";
import { EMAIL } from "@/lib/requests/body";
import { initials, type Tx } from "@/lib/requests/save";
import { oneAtATime } from "./credit";

export const JOIN_DAYS = 14;
export const JOIN_COOKIE = "blank-join";

function mac(id: number): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  // named for its one use, so this signature is no good for anything else the secret signs
  return createHmac("sha256", secret).update(`refer:${id}`).digest().subarray(0, 16).toString("base64url");
}
export const joinToken = (id: number) => `${id}-${mac(id)}`;
export const joinPath = (id: number) => `/refer/${joinToken(id)}`;

/** The link's id, when the token is one of ours. */
export function readJoinToken(token: string | null | undefined): number | null {
  const said = /^(\d{1,15})-([\w-]{22})$/.exec(token ?? "");
  if (!said?.[1] || !said[2]) return null;
  const [given, right] = [Buffer.from(said[2]), Buffer.from(mac(Number(said[1])))];
  return given.length === right.length && timingSafeEqual(given, right) ? Number(said[1]) : null;
}

type Link = typeof referrerLink.$inferSelect;
type Reader = Pick<Database, "select">;
const isOpen = (l: Link, r: { email: string | null; endedAt: Date | null }, now: Date) => !l.usedAt && !l.revokedAt && l.expiresAt > now && !r.email && !r.endedAt;

/** The joining link of `referrerId`: the one that works, or a new one. */
export const joiningLink = Effect.fn("joiningLink")(function* (input: { referrerId: string; by: Editor; now?: Date }) {
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ linkId: number; expiresAt: Date }>> => {
    const [r] = await tx.select().from(referrer).where(eq(referrer.id, input.referrerId)).for("update");
    if (!r || r.endedAt) return refused("They aren't a referrer now.");
    if (r.email) return refused("They've joined already.");
    return { kind: "done", ...(await makeLink(tx, r.id, input.by, now)) };
  });
});

/** The same, inside a transaction that has the referrer locked or has just made them. */
export async function makeLink(tx: Tx, referrerId: string, by: Editor, now: Date): Promise<{ linkId: number; expiresAt: Date }> {
  const rows = await tx.select().from(referrerLink).where(eq(referrerLink.referrerId, referrerId)).orderBy(desc(referrerLink.id));
  const open = rows.find((l) => isOpen(l, { email: null, endedAt: null }, now));
  if (open) return { linkId: open.id, expiresAt: open.expiresAt };
  const expiresAt = new Date(now.getTime() + JOIN_DAYS * 86_400_000);
  const [row] = await tx.insert(referrerLink).values({ referrerId, createdBy: by.id, createdAt: now, expiresAt }).returning({ id: referrerLink.id });
  if (!row) throw new Error("the link insert returned nothing");
  return { linkId: row.id, expiresAt };
}

/** The email that carries a joining link, 10 s after the crew presses, so Undo can stop it. */
export const emailJoining = Effect.fn("emailJoining")(function* (input: { referrerId: string; to: string; by: Editor; now?: Date }) {
  const { referrerId, by, now = new Date() } = input;
  const to = input.to.trim();
  return yield* transact(async (tx): Promise<Outcome<{ key: string }>> => {
    if (to.length > 254 || !EMAIL.test(to)) return refused("That doesn't look like an email.");
    const [r] = await tx.select().from(referrer).where(eq(referrer.id, referrerId)).for("update");
    if (!r || r.endedAt) return refused("They aren't a referrer now.");
    if (r.email) return refused("They've joined already.");
    const { linkId } = await makeLink(tx, r.id, by, now);
    const key = `referrer-link:${linkId}:${now.getTime()}`;
    await enqueue(tx, { kind: "referrer-link", key, payload: { linkId, referrerId, to, crewId: by.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", key };
  });
});

export const stopJoiningEmail = Effect.fn("stopJoiningEmail")(function* (key: string) {
  return yield* transact(async (tx): Promise<Outcome<object>> => (key.startsWith("referrer-link:") && (await stopJob(tx, key)) ? { kind: "done" } : refused("Too late to undo. The email has gone.")));
});

/** What a link's page shows. `used` is only ever for one that somebody joined with. */
export type Joining = { state: "open"; name: string; by: string } | { state: "used"; referrerId: string } | { state: "dead" };

async function read(db: Reader, id: number | null) {
  if (id === null) return null;
  const [row] = await db.select({ l: referrerLink, r: referrer, by: crew.name }).from(referrerLink).innerJoin(referrer, eq(referrer.id, referrerLink.referrerId)).innerJoin(crew, eq(crew.id, referrerLink.createdBy)).where(eq(referrerLink.id, id));
  return row ?? null;
}

export async function findJoining(db: Database, token: string, now = new Date()): Promise<Joining> {
  const row = await read(db, readJoinToken(token));
  if (!row) return { state: "dead" };
  if (row.l.usedAt) return { state: "used", referrerId: row.r.id };
  if (!isOpen(row.l, row.r, now)) return { state: "dead" };
  return { state: "open", name: row.r.name, by: row.by };
}

export type Claimed = "claimed" | "email" | "taken" | "dead";

/** Write the address someone typed on the link. A crew address is refused; it says no more than that it can't be used. */
export async function claimJoining(db: Database, token: string, email: string, now = new Date()): Promise<Claimed> {
  const address = email.trim().toLowerCase();
  if (address.length > 254 || !EMAIL.test(address)) return "email";
  const row = await read(db, readJoinToken(token));
  if (!row || !isOpen(row.l, row.r, now)) return "dead";
  const [member] = await db.select({ id: crew.id }).from(crew).where(sql`lower(${crew.email}) = ${address}`);
  if (member) return "taken";
  await db.update(referrerLink).set({ claimedEmail: address }).where(and(eq(referrerLink.id, row.l.id), isNull(referrerLink.usedAt)));
  return "claimed";
}

/** Who `email` would join as with the link in this browser's cookie, or null. */
export async function openJoining(db: Database, token: string | null | undefined, email: string, now = new Date()): Promise<{ name: string } | null> {
  const row = await read(db, readJoinToken(token));
  return row && isOpen(row.l, row.r, now) && row.l.claimedEmail === email.trim().toLowerCase() ? { name: row.r.name } : null;
}

export type Joined = "joined" | "already" | "dead";

/**
 * `email`, which its owner has just proven, becomes the referrer's. "already" when the address is another referrer's:
 * neither changes, and the crew sees it on the row. Their own projects stop counting as brought by them.
 */
export async function acceptJoining(db: Database, token: string | null | undefined, email: string, now = new Date()): Promise<Joined> {
  const id = readJoinToken(token);
  const address = email.trim().toLowerCase();
  if (id === null) return "dead";
  return db.transaction(async (tx) => {
    const first = await read(tx, id);
    if (!first) return "dead";
    const own = await tx.select({ id: client.id }).from(client).where(sql`lower(${client.contactEmail}) = ${address}`);
    // the projects first, then the one-at-a-time lock, then the referrer: the order every other write takes
    const mine = [];
    for (const c of own) mine.push(...(await tx.select().from(project).where(and(eq(project.clientId, c.id), eq(project.referrerId, first.r.id))).orderBy(asc(project.id)).for("update")));
    await oneAtATime(tx);
    await tx.select({ id: referrer.id }).from(referrer).where(eq(referrer.id, first.r.id)).for("update");
    const row = await read(tx, id);
    if (!row) return "dead";
    if (row.l.usedAt && row.r.email?.toLowerCase() === address) return "joined";
    if (!isOpen(row.l, row.r, now) || row.l.claimedEmail !== address) return "dead";
    const [member] = await tx.select({ id: crew.id }).from(crew).where(sql`lower(${crew.email}) = ${address}`);
    if (member) return "dead";
    const [other] = await tx.select({ id: referrer.id }).from(referrer).where(sql`lower(${referrer.email}) = ${address}`);
    if (other) return "already";
    const one = own.length === 1 && own[0] ? own[0].id : null;
    const [held] = one ? await tx.select({ id: referrer.id }).from(referrer).where(eq(referrer.clientId, one)) : [];
    const clientId = row.r.clientId ?? (one && !held ? one : null);
    await tx.update(referrer).set({ email: address, clientId }).where(eq(referrer.id, row.r.id));
    await tx.update(referrerLink).set({ usedAt: now }).where(eq(referrerLink.id, id));
    for (const p of mine) {
      await tx.update(project).set({ referrerId: null, referrer: null, referralScope: "none", creditedFrom: null, rev: p.rev + 1 }).where(eq(project.id, p.id));
      await tx.insert(activity).values({ projectId: p.id, initials: initials(row.r.name), text: `${row.r.name} joined as a referrer, and nobody refers themselves`, at: now });
    }
    await tx.insert(audit).values({ crewId: row.l.createdBy, projectId: null, action: "referrer joined", before: {}, after: { referrerId: row.r.id, linkId: id, email: address, clientId, untagged: mine.map((p) => p.id) }, at: now });
    return "joined";
  });
}
